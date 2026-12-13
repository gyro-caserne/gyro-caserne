import { gardesApresDemande } from '../gardes/ecritures.ts';
import { equipeAuMoment } from '../planning/calendrier.ts';
import { and, eq, gt, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { sansRetourChariot } from '../commun.ts';
import { exigerDateHeure, existeAParis } from '../dates.ts';
import { aLeDroit, type Acteur } from '../droits.ts';
import { DonneeInvalide, RefusDroit } from '../erreurs.ts';
import { ligneJournal, ligneJournalSi } from '../journal.ts';
import type { EtatDemande } from '../listes.ts';
import type { Periode, Reglage } from '../planning/calendrier.ts';
import type { Convocation } from '../murs.ts';
import { convoque, equipeLe } from '../planning/annee.ts';
import { anneePlanning, demandeRemplacement, destinataireRemplacement, manoeuvre, personne, publication, reponseEvenement } from '../schema.ts';
import { avis } from './avis.ts';
import { aCouvrir, parHeures, astreintesDe, disponible, disponibles, exigerCreneau, libresEnPartie, libresSur, lireContexte, manque, mesTranches, morceaux, periodesDe, exigerRemplacants, peutRemplacer, quiTranche, sansEngagement, tranchesDuJour, valideurs, type Contexte, type LigneDemande } from './contexte.ts';
import { fermerOrigines, libererPartie, prendre } from './partage.ts';
import { heure, texteDemande } from './tranches.ts';
import { texteDurees } from './court.ts';
import { accorder, ecrituresRefus, exigerQuiTranche, finAuChef } from './au-chef.ts';

// Les gestes d'une demande de remplacement ou d'échange. Chaque écriture vérifie l'état attendu : deux gestes simultanés
// ne s'appliquent jamais tous les deux (une seule acceptation d'une demande ouverte).

const MOT_MAX = 200;
const PERIODES_MAX = 21;
// Au-delà, autant prévenir tout le monde.
const CHOISIS_MAX = 50;
const parmi = (ids: number[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;
const derniere = sql<number>`(select max(${demandeRemplacement.id}) from ${demandeRemplacement})`;

export function moiDe(acteur: Acteur): number {
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	return acteur.id;
}

export const journalDemande = (base: Base, moi: number, action: string, cibleId: number | SQL, details: object, maintenant: string) =>
	ligneJournal(base, { acteur: `personne:${moi}`, action, cibleType: 'demande_remplacement', cibleId, details }, maintenant);

export function motDe(valeur: unknown): string | null {
	const propre = typeof valeur === 'string' ? sansRetourChariot(valeur).trim() : '';
	if (propre.length > MOT_MAX) throw new DonneeInvalide('Mot trop long');
	return propre || null;
}

export const nomDe = (ctx: Contexte, id: number | null) => {
	const a = ctx.agents.find((x) => x.id === id);
	return a ? `${a.prenom} ${a.nom}` : 'Un collègue';
};

// Les périodes demandées doivent être des tranches à venir de son astreinte, libres de toute autre demande.
export function exigerTranches(ctx: Contexte, id: number, periodes: Periode[]): Periode[] {
	if (!Array.isArray(periodes) || periodes.length === 0) throw new DonneeInvalide('Choisissez au moins une période');
	if (periodes.length > PERIODES_MAX) throw new DonneeInvalide('Trop de périodes');
	const siennes = mesTranches(ctx, id).flatMap((s) => s.tranches);
	const choisies = [...new Map(periodes.map((p) => [`${p?.debut}|${p?.fin}`, p])).values()];
	for (const p of choisies) {
		const t = siennes.find((x) => x.debut === p?.debut && x.fin === p?.fin);
		if (!t) throw new DonneeInvalide('Période inconnue ou déjà commencée');
		if (t.prise) throw new DonneeInvalide('Période déjà dans une demande');
	}
	return choisies.map((p) => ({ debut: p.debut, fin: p.fin })).sort((a, b) => a.debut.localeCompare(b.debut));
}

// L'équipe d'astreinte de la première période : son chef valide.
// L'équipe de la période (pendant une fête du centre, l'équipe imposée) : ses chefs valident.
export const equipeDe = (ctx: Contexte, id: number, p: Periode) => {
	const s = astreintesDe(ctx, id).find((x) => x.periodes.some((y) => y.debut <= p.debut && p.debut < y.fin));
	return s ? equipeAuMoment(s, p.debut) : null;
};

export async function exigerDemander(base: Base, acteur: Acteur, maintenant: string) {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	if (!(await aLeDroit(base, acteur, 'DEMANDER_REMPLACEMENT', { type: 'centre' }, aujourdhui))) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' });
	return moi;
}

export const URL_POUR_MOI = '/remplacements?onglet=pour-moi';

// À qui : `cibleId` (un collègue), `choisis` (des collègues cochés), ou aucun des deux (tous les disponibles).
type Pour = { cibleId?: number | null; choisis?: number[] | null };

// Une demande de remplacement : ciblée (un collègue disponible), à des collègues cochés, ou ouverte (tous les disponibles la reçoivent).
export async function demanderRemplacement(base: Base, acteur: Acteur, d: { periodes: Periode[]; mot?: string | null } & Pour, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const ctx = await lireContexte(base, maintenant, reglage);
	const periodes = exigerTranches(ctx, moi, d.periodes);
	return envoyerRemplacement(base, ctx, moi, { periodes, pour: d, mot: d.mot, creneau: false }, maintenant);
}

// Un remplacement sur un créneau : début et fin libres dans ses astreintes (exigerCreneau), puis le circuit de la garde entière.
export async function demanderCreneau(base: Base, acteur: Acteur, d: { debut: string; fin: string; mot?: string | null } & Pour, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const ctx = await lireContexte(base, maintenant, reglage);
	const creneau = exigerCreneau(ctx, moi, d);
	return envoyerRemplacement(base, ctx, moi, { periodes: [creneau], pour: d, mot: d.mot, creneau: true }, maintenant);
}

// Les collègues visés, vérifiés : chacun opérationnel et libre sur toutes les heures (`libres`), ni soi ni deux fois.
// Un seul coché : c'est le collègue précis (`cibleId`). Rien : tous les disponibles (`null`).
function exigerPour(ctx: Contexte, moi: number, pour: Pour, libres: Periode[], indisponible: DonneeInvalide): { cibleId: number | null; choisis: number[] | null } {
	const cible = pour.cibleId ?? null;
	const choisis = pour.choisis ?? null;
	if (cible !== null && choisis !== null) throw new DonneeInvalide('Choisissez tout le monde, un collègue ou des collègues');
	const ids = cible !== null ? [cible] : choisis;
	if (ids === null) return { cibleId: null, choisis: null };
	if (!Array.isArray(ids) || ids.length === 0) throw new DonneeInvalide('Choisissez au moins un collègue');
	if (ids.length > CHOISIS_MAX) throw new DonneeInvalide('Trop de collègues choisis');
	if (new Set(ids).size !== ids.length) throw new DonneeInvalide('Collègue choisi deux fois');
	for (const id of ids) {
		if (!Number.isInteger(id) || id === moi) throw indisponible;
		exigerRemplacants(ctx, id);
		if (!disponible(ctx, id, libres)) throw indisponible;
	}
	return ids.length === 1 ? { cibleId: ids[0]!, choisis: null } : { cibleId: null, choisis: ids };
}

// L'envoi d'une demande de gardes ou d'un créneau : ciblée sur un collègue libre, à des collègues libres cochés, ou ouverte à tous les disponibles.
async function envoyerRemplacement(base: Base, ctx: Contexte, moi: number, d: { periodes: Periode[]; pour: Pour; mot?: string | null; creneau: boolean }, maintenant: string): Promise<number> {
	const { periodes } = d;
	const mot = motDe(d.mot);
	const libres = d.creneau ? morceaux(ctx, periodes) : periodes;
	const { cibleId, choisis } = exigerPour(ctx, moi, d.pour, libres, new DonneeInvalide(d.creneau ? 'Collègue indisponible sur ce créneau' : 'Collègue indisponible sur ces périodes'));
	let destinataires: number[];
	// Ouverte : aussi ceux qui ne sont libres que sur une partie, avec ces heures-là (décision 0055).
	let enPartie: { id: number; libres: Periode[] }[] = [];
	if (cibleId !== null) destinataires = [cibleId];
	else if (choisis !== null) destinataires = choisis;
	else {
		destinataires = disponibles(ctx, moi, libres).map((a) => a.id);
		enPartie = libresEnPartie(ctx, moi, periodes);
	}
	const texte = `${nomDe(ctx, moi)}, ${texteDemande(periodes, d.creneau)}`;
	const [lignes] = await base.batch([
		base
			.insert(demandeRemplacement)
			.values({ genre: 'remplacement', creneau: d.creneau ? 1 : null, demandeurId: moi, cibleId, choisis: choisis && JSON.stringify(choisis), periodes: JSON.stringify(periodes), equipeId: equipeDe(ctx, moi, periodes[0]!), debut: periodes[0]!.debut, mot, etat: 'attente', creeLe: maintenant })
			.returning({ id: demandeRemplacement.id }),
		ecrireDestinataires(base, derniere, [...destinataires, ...enPartie.map((x) => x.id)]),
		journalDemande(base, moi, d.creneau ? 'demander_creneau' : 'demander_remplacement', derniere, { periodes: periodes.length, ciblee: cibleId !== null, ...(choisis ? { choisis: choisis.length } : {}), destinataires: destinataires.length + enPartie.length }, maintenant),
		...avis(base, destinataires, derniere, 'recue', texte, URL_POUR_MOI, maintenant),
		...avisEnPartie(base, enPartie, derniere, texte, maintenant)
	]);
	return lignes[0]!.id;
}

export function exigerDebutCourt(debut: unknown, maintenant: string): asserts debut is string {
	if (typeof debut !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:(00|15|30|45)$/.test(debut) || Number.isNaN(Date.parse(`${debut}:00Z`))) throw new DonneeInvalide('Début au quart d’heure');
	if (debut <= maintenant.slice(0, 16)) throw new DonneeInvalide('Début déjà passé');
	if (!existeAParis(debut)) throw new DonneeInvalide('Cette heure n’existe pas cette nuit-là (passage à l’heure d’été)');
}

// Une plage de quelques heures (une des durées du centre) dans une tranche de son astreinte du jour, libre de toute demande.
// Le contexte est lu avec les durées du remplacement court.
export function exigerPlageCourte(ctx: Contexte, moi: number, d: { debut: string; duree: number }): Periode {
	if (!ctx.durees.includes(d.duree)) throw new DonneeInvalide(`Durée de ${texteDurees(ctx.durees)}`);
	const plage = { debut: d.debut, fin: new Date(Date.parse(`${d.debut}:00Z`) + d.duree * 3_600_000).toISOString().slice(0, 16) };
	const tranche = tranchesDuJour(ctx, moi).find((t) => t.debut <= plage.debut && plage.debut < t.fin);
	if (!tranche) throw new DonneeInvalide('La plage doit tenir dans votre astreinte du jour');
	if (plage.fin > tranche.fin) throw new DonneeInvalide(`La plage doit finir à ${heure(tranche.fin)} au plus tard`);
	if (!sansEngagement(ctx, moi, [plage])) throw new DonneeInvalide('Période déjà dans une demande');
	return plage;
}

// Un remplacement court : une des durées du centre (2 ou 3 h par défaut) dans une tranche de son astreinte du jour, début au quart d'heure,
// à venir. Ouvert à tous les disponibles, ou à des collègues libres choisis.
export async function demanderRemplacementCourt(base: Base, acteur: Acteur, d: { debut: string; duree: number; mot?: string | null } & Pour, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	exigerDebutCourt(d.debut, maintenant);
	const ctx = await lireContexte(base, maintenant, reglage, true);
	const plage = exigerPlageCourte(ctx, moi, d);
	const mot = motDe(d.mot);
	const { cibleId, choisis } = exigerPour(ctx, moi, d, [plage], new DonneeInvalide('Collègue indisponible sur ces heures'));
	const destinataires = cibleId !== null ? [cibleId] : (choisis ?? disponibles(ctx, moi, [plage]).map((a) => a.id));
	const [lignes] = await base.batch([
		base
			.insert(demandeRemplacement)
			.values({ genre: 'remplacement', court: 1, demandeurId: moi, cibleId, choisis: choisis && JSON.stringify(choisis), periodes: JSON.stringify([plage]), equipeId: equipeDe(ctx, moi, plage), debut: plage.debut, mot, etat: 'attente', creeLe: maintenant })
			.returning({ id: demandeRemplacement.id }),
		ecrireDestinataires(base, derniere, destinataires),
		journalDemande(base, moi, 'demander_remplacement_court', derniere, { duree: d.duree, ...(cibleId !== null || choisis ? { choisis: destinataires.length } : {}), destinataires: destinataires.length }, maintenant),
		...avis(base, destinataires, derniere, 'recue', `${nomDe(ctx, moi)}, ${texteDemande([plage])}`, URL_POUR_MOI, maintenant, undefined, 'remplacements', true)
	]);
	return lignes[0]!.id;
}

// Ceux qui ne sont libres que sur une partie : la demande, et les heures qu'ils peuvent prendre. Un avis par texte.
export function avisEnPartie(base: Base, enPartie: { id: number; libres: Periode[] }[], demandeId: number | SQL, texte: string, maintenant: string, si?: SQL) {
	const parTexte = new Map<string, number[]>();
	for (const x of enPartie) {
		const t = `${texte}, vous êtes libre ${texteDemande(x.libres, true)}`;
		parTexte.set(t, [...(parTexte.get(t) ?? []), x.id]);
	}
	return [...parTexte].flatMap(([t, ids]) => avis(base, ids, demandeId, 'recue', t, URL_POUR_MOI, maintenant, si));
}

export const ecrireDestinataires = (base: Base, demandeId: number | SQL, ids: number[], si?: SQL) =>
	base
		.insert(destinataireRemplacement)
		.select(
			base
				.select({ demandeId: sql<number>`${demandeId}`.as('demande_id'), personneId: personne.id, refuseLe: sql<string | null>`null`.as('refuse_le') })
				.from(personne)
				.where(and(inArray(personne.id, parmi(ids)), si))
		)
		.onConflictDoNothing();

// Un échange : ses périodes contre des périodes de l'astreinte d'un collègue, en même temps. Lui seul la reçoit.
export async function proposerEchange(base: Base, acteur: Acteur, d: { periodes: Periode[]; cibleId: number; periodesCible: Periode[]; mot?: string | null }, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const ctx = await lireContexte(base, maintenant, reglage);
	const periodes = exigerTranches(ctx, moi, d.periodes);
	if (!Number.isInteger(d.cibleId) || d.cibleId === moi || !ctx.agents.some((a) => a.id === d.cibleId)) throw new DonneeInvalide('Collègue inconnu');
	exigerRemplacants(ctx, moi, d.cibleId);
	const periodesCible = exigerTranches(ctx, d.cibleId, d.periodesCible);
	if (!disponible(ctx, d.cibleId, periodes) || !disponible(ctx, moi, periodesCible)) throw new DonneeInvalide('Collègue indisponible sur ces périodes');
	const mot = motDe(d.mot);
	const debut = [periodes[0]!.debut, periodesCible[0]!.debut].sort()[0]!;
	const texte = `${nomDe(ctx, moi)} propose un échange, ${texteDemande(periodes)} contre ${texteDemande(periodesCible)}`;
	const [lignes] = await base.batch([
		base
			.insert(demandeRemplacement)
			.values({ genre: 'echange', demandeurId: moi, cibleId: d.cibleId, periodes: JSON.stringify(periodes), periodesCible: JSON.stringify(periodesCible), equipeId: equipeDe(ctx, moi, periodes[0]!), debut, mot, etat: 'attente', creeLe: maintenant })
			.returning({ id: demandeRemplacement.id }),
		ecrireDestinataires(base, derniere, [d.cibleId]),
		journalDemande(base, moi, 'proposer_echange', derniere, { periodes: periodes.length, periodesCible: periodesCible.length }, maintenant),
		...avis(base, [d.cibleId], derniere, 'recue', texte, URL_POUR_MOI, maintenant)
	]);
	return lignes[0]!.id;
}

// Les manœuvres à venir, non annulées, d'une année publiée : les seules qui s'échangent. Un brouillon reste invisible des agents.
export const lireManoeuvres = (base: Base, maintenant: string) =>
	base
		.select({ id: manoeuvre.id, debut: manoeuvre.debut, theme: manoeuvre.theme, convoques: manoeuvre.convoques, publicationId: manoeuvre.publicationId })
		.from(manoeuvre)
		.innerJoin(anneePlanning, and(eq(anneePlanning.annee, sql`cast(substr(${manoeuvre.debut}, 1, 4) as integer)`), isNotNull(anneePlanning.publieeLe)))
		.where(and(isNull(manoeuvre.annuleeLe), gt(manoeuvre.debut, maintenant.slice(0, 16))));
export type ManoeuvreLue = Awaited<ReturnType<typeof lireManoeuvres>>[number];

const convoqueA = (ctx: Contexte, m: ManoeuvreLue, id: number) => {
	const c = JSON.parse(m.convoques) as Convocation;
	return c !== 'tous' && convoque(c, equipeLe(ctx.affectations.filter((a) => a.personneId === id), m.debut.slice(0, 10)), id);
};

// Pour l'écran : mes manœuvres échangeables, et celles de chaque collègue (où je ne suis pas convoqué). Rien pour un non-opérationnel, ni avec lui.
export async function manoeuvresEchangeables(base: Base, acteur: Acteur, maintenant: string, reglage: Reglage) {
	const moi = moiDe(acteur);
	const [ctx, manoeuvres] = await Promise.all([lireContexte(base, maintenant, reglage), lireManoeuvres(base, maintenant)]);
	const vue = (m: ManoeuvreLue) => ({ id: m.id, debut: m.debut, theme: m.theme });
	const miennes = peutRemplacer(ctx, moi) ? manoeuvres.filter((m) => convoqueA(ctx, m, moi)) : [];
	return {
		miennes: miennes.map(vue),
		collegues: ctx.agents
			.filter((a) => a.id !== moi && peutRemplacer(ctx, moi) && peutRemplacer(ctx, a.id))
			// `aussiA` : mes manœuvres où il est aussi convoqué (il ne peut pas y prendre ma place).
			.map((a) => ({ id: a.id, prenom: a.prenom, nom: a.nom, manoeuvres: manoeuvres.filter((m) => convoqueA(ctx, m, a.id) && !convoqueA(ctx, m, moi)).map(vue), aussiA: miennes.filter((m) => convoqueA(ctx, m, a.id)).map((m) => m.id) }))
			.filter((a) => a.manoeuvres.length > 0)
			.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'))
	};
}

// Chacun convoqué à la manœuvre de l'autre : vérifié à la proposition et à l'acceptation.
function exigerEchangeManoeuvre(ctx: Contexte, manoeuvres: ManoeuvreLue[], d: { demandeurId: number; cibleId: number; manoeuvreId: number; manoeuvreCibleId: number }) {
	const m1 = manoeuvres.find((m) => m.id === d.manoeuvreId);
	const m2 = manoeuvres.find((m) => m.id === d.manoeuvreCibleId);
	if (!m1 || !m2 || m1.id === m2.id) throw new DonneeInvalide('Manœuvre inconnue, passée ou annulée');
	if (JSON.parse(m1.convoques) === 'tous' || JSON.parse(m2.convoques) === 'tous') throw new DonneeInvalide('Une manœuvre de tout le centre ne s’échange pas');
	const ok = convoqueA(ctx, m1, d.demandeurId) && !convoqueA(ctx, m2, d.demandeurId) && convoqueA(ctx, m2, d.cibleId) && !convoqueA(ctx, m1, d.cibleId);
	if (!ok) throw new DonneeInvalide('Chacun doit être convoqué à sa manœuvre, et pas à celle de l’autre');
	return { m1, m2 };
}

// Échanger sa place à une manœuvre contre celle d'un collègue à une autre. Pas de validation : le chef de garde est informé.
export async function proposerEchangeManoeuvre(base: Base, acteur: Acteur, d: { manoeuvreId: number; cibleId: number; manoeuvreCibleId: number; mot?: string | null }, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const [ctx, manoeuvres] = await Promise.all([lireContexte(base, maintenant, reglage), lireManoeuvres(base, maintenant)]);
	if (!Number.isInteger(d.cibleId) || d.cibleId === moi || !ctx.agents.some((a) => a.id === d.cibleId)) throw new DonneeInvalide('Collègue inconnu');
	exigerRemplacants(ctx, moi, d.cibleId);
	const { m1, m2 } = exigerEchangeManoeuvre(ctx, manoeuvres, { demandeurId: moi, cibleId: d.cibleId, manoeuvreId: d.manoeuvreId, manoeuvreCibleId: d.manoeuvreCibleId });
	const deja = ctx.demandes.some((x) => x.genre === 'manoeuvre' && x.etat === 'attente' && x.demandeurId === moi && x.manoeuvreId === m1.id);
	if (deja) throw new DonneeInvalide('Échange déjà proposé pour cette manœuvre');
	const mot = motDe(d.mot);
	const texte = `${nomDe(ctx, moi)} propose d’échanger la manœuvre « ${m1.theme} » contre « ${m2.theme} »`;
	const [lignes] = await base.batch([
		base
			.insert(demandeRemplacement)
			.values({
				genre: 'manoeuvre',
				demandeurId: moi,
				cibleId: d.cibleId,
				manoeuvreId: m1.id,
				manoeuvreCibleId: m2.id,
				equipeId: equipeLe(ctx.affectations.filter((a) => a.personneId === moi), m1.debut.slice(0, 10)),
				debut: [m1.debut, m2.debut].sort()[0]!,
				mot,
				etat: 'attente',
				creeLe: maintenant
			})
			.returning({ id: demandeRemplacement.id }),
		ecrireDestinataires(base, derniere, [d.cibleId]),
		journalDemande(base, moi, 'proposer_echange_manoeuvre', derniere, { manoeuvreId: m1.id, manoeuvreCibleId: m2.id }, maintenant),
		...avis(base, [d.cibleId], derniere, 'recue', texte, URL_POUR_MOI, maintenant)
	]);
	return lignes[0]!.id;
}

// L'un prend la place de l'autre : retiré de sa convocation, ajouté à celle de l'autre.
export function echangerPlace(c: Convocation, part: number, vient: number): Convocation {
	if (c === 'tous') return c;
	const x = Array.isArray(c) ? { equipes: c, ajoutes: [] as number[], retires: [] as number[] } : c;
	const ajoutes = x.ajoutes.filter((id) => id !== part);
	const retires = x.retires.filter((id) => id !== vient);
	if (!x.ajoutes.includes(part)) retires.push(part);
	if (!x.retires.includes(vient)) ajoutes.push(vient);
	return { equipes: x.equipes, ajoutes, retires };
}

// Les convocations et les réponses suivent : chacun est noté présent à sa nouvelle manœuvre. `si` : l'échange vient d'être conclu.
function ecrituresManoeuvre(base: Base, m: ManoeuvreLue, part: number, vient: number, si: SQL) {
	const convoques = JSON.stringify(echangerPlace(JSON.parse(m.convoques) as Convocation, part, vient));
	return [
		base.update(manoeuvre).set({ convoques }).where(and(eq(manoeuvre.id, m.id), si)),
		...(m.publicationId === null
			? []
			: [
					base.update(publication).set({ convoques }).where(and(eq(publication.id, m.publicationId), si)),
					base.delete(reponseEvenement).where(and(eq(reponseEvenement.publicationId, m.publicationId), inArray(reponseEvenement.personneId, [part, vient]), si)),
					base.insert(reponseEvenement).select(
						base
							.select({ publicationId: sql<number>`${m.publicationId}`.as('publication_id'), personneId: personne.id, reponse: sql<'present'>`'present'`.as('reponse') })
							.from(personne)
							.where(and(eq(personne.id, vient), si))
					)
				])
	] as const;
}

// Un seul batch : conclu seulement si les deux convocations n'ont pas changé depuis leur lecture (un autre échange, le chef).
async function accepterManoeuvre(base: Base, d: LigneDemande, moi: number, ctx: Contexte, maintenant: string): Promise<'conclue'> {
	const manoeuvres = await lireManoeuvres(base, maintenant);
	const { m1, m2 } = exigerEchangeManoeuvre(ctx, manoeuvres, { demandeurId: d.demandeurId, cibleId: moi, manoeuvreId: d.manoeuvreId!, manoeuvreCibleId: d.manoeuvreCibleId! });
	const inchangee = (m: ManoeuvreLue) => sql`exists (select 1 from ${manoeuvre} where ${manoeuvre.id} = ${m.id} and ${manoeuvre.convoques} = ${m.convoques})`;
	const si = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.etat} = 'conclue' and ${demandeRemplacement.remplacantId} = ${moi} and ${demandeRemplacement.trancheeLe} = ${maintenant})`;
	const texte = `${nomDe(ctx, moi)} prend « ${m1.theme} », ${nomDe(ctx, d.demandeurId)} prend « ${m2.theme} »`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'conclue', remplacantId: moi, accepteeLe: maintenant, trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'attente'), inchangee(m1), inchangee(m2))),
		...ecrituresManoeuvre(base, m1, d.demandeurId, moi, si),
		...ecrituresManoeuvre(base, m2, moi, d.demandeurId, si),
		journalDemande(base, moi, 'accepter_echange_manoeuvre', d.id, {}, maintenant),
		...avis(base, [d.demandeurId], d.id, 'acceptee', texte, url(d.id), maintenant, si),
		...avis(base, valideurs(ctx.chefs, d.equipeId, d.demandeurId, moi), d.id, 'informe', texte, url(d.id), maintenant, si)
	]);
	const [apres] = await base.select({ etat: demandeRemplacement.etat, remplacantId: demandeRemplacement.remplacantId }).from(demandeRemplacement).where(eq(demandeRemplacement.id, d.id));
	if (apres?.etat !== 'attente' && apres?.remplacantId !== moi) throw dejaTraitee();
	if (apres?.etat !== 'conclue') throw new DonneeInvalide('Échange impossible, une convocation a changé. Réessayez');
	return 'conclue';
}

// La demande, lue dans le contexte ; elle doit être en cours. Une partie prise : sa demande d'origine et ses destinataires aussi,
// dans les mêmes requêtes.
export async function lireDemande(base: Base, id: number, maintenant: string, reglage: Reglage) {
	if (!Number.isInteger(id) || id < 1) throw new DonneeInvalide('Demande introuvable');
	const lien = sql`(select ${demandeRemplacement.origineId} from ${demandeRemplacement} where ${demandeRemplacement.id} = ${id})`;
	const [lignes, tous, ctx] = await Promise.all([
		base.select().from(demandeRemplacement).where(or(eq(demandeRemplacement.id, id), eq(demandeRemplacement.id, lien))),
		base.select().from(destinataireRemplacement).where(or(eq(destinataireRemplacement.demandeId, id), eq(destinataireRemplacement.demandeId, lien))),
		lireContexte(base, maintenant, reglage)
	]);
	const d = lignes.find((x) => x.id === id);
	if (!d) throw new DonneeInvalide('Demande introuvable');
	const origine = lignes.find((x) => x.id !== id) ?? null;
	return { d, destinataires: tous.filter((x) => x.demandeId === id), ctx, origine, destinatairesOrigine: tous.filter((x) => x.demandeId !== id) };
}

const commencee = (d: LigneDemande, maintenant: string) => d.debut <= maintenant.slice(0, 16);
// Déjà tranchée : par qui, si c'est une personne (le chef de centre et l'adjoint agissent tous les deux, le second l'apprend ainsi).
export const dejaTraitee = (ctx?: Contexte, trancheePar?: string | null) => {
	const qui = /^personne:(\d+)$/.exec(trancheePar ?? '')?.[1];
	return new DonneeInvalide(ctx && qui ? `Déjà traité par ${nomDe(ctx, Number(qui))}` : 'Cette demande a déjà été traitée');
};
// Après un geste d'un chef : s'il n'a rien écrit (un autre est passé avant, à la même minute), il l'apprend.
// `partie` : une partie qui se libère ; restée en l'état, c'est que la demande d'origine a changé entre-temps (une autre partie prise).
async function exigerTranchee(base: Base, ctx: Contexte, id: number, moi: number, maintenant: string, partie = false) {
	const [apres] = await base.select({ par: demandeRemplacement.trancheePar, le: demandeRemplacement.trancheeLe, etat: demandeRemplacement.etat }).from(demandeRemplacement).where(eq(demandeRemplacement.id, id));
	if (apres?.par === `personne:${moi}` && apres.le === maintenant) return;
	if (partie && (apres?.etat === 'a_valider' || apres?.etat === 'conclue')) throw new DonneeInvalide('La demande vient de changer. Réessayez');
	throw dejaTraitee(ctx, apres?.par);
}
const journalDemandeSi = (base: Base, moi: number, action: string, id: number, details: object, maintenant: string, si: SQL) =>
	ligneJournalSi(base, { acteur: `personne:${moi}`, action, cibleType: 'demande_remplacement', cibleId: id, details }, maintenant, si);
const url = (id: number) => `/remplacements/${id}`;
// La décision écrite est bien celle-ci : l'état et la date du geste.
// `par` : et c'est bien ce geste-là (deux chefs à la même minute).
const decidee = (id: number, etat: EtatDemande, maintenant: string, par?: number) =>
	sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${id} and ${demandeRemplacement.etat} = ${etat} and ${demandeRemplacement.trancheeLe} = ${maintenant}${par === undefined ? sql`` : sql` and ${demandeRemplacement.trancheePar} = ${`personne:${par}`}`})`;

export const texteDe = (ctx: Contexte, d: LigneDemande) =>
	d.genre === 'echange' ? `${texteDemande(periodesDe(d.periodes))} contre ${texteDemande(periodesDe(d.periodesCible))}` : texteDemande(periodesDe(d.periodes), parHeures(d));

// Accepter : le collègue visé, ou un destinataire d'une demande ouverte. Une aptitude contrôlée manque : à valider par le chef.
export async function accepterDemande(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<'conclue' | 'a_valider'> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const { d, destinataires, ctx } = await lireDemande(base, id, maintenant, reglage);
	exigerRemplacants(ctx, moi);
	exigerRecue(d, destinataires, moi);
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	// Un échange proposé par un agent qui n'est plus opérationnel depuis ne se conclut plus.
	if (d.genre !== 'remplacement') exigerRemplacants(ctx, d.demandeurId);
	if (d.genre === 'manoeuvre') return accepterManoeuvre(base, d, moi, ctx, maintenant);
	// Déjà partagée : « Tout », c'est tout le reste, pris comme une partie.
	if (d.periodesDemandees !== null) {
		if (!disponible(ctx, moi, aCouvrir(ctx, d), id)) throw new DonneeInvalide('Vous n’êtes pas disponible sur ces périodes');
		return prendre(base, ctx, d, destinataires, moi, periodesDe(d.periodes), maintenant);
	}
	return accepterLue(base, d, moi, ctx, maintenant);
}

// Reçue par l'agent, encore ouverte.
export function exigerRecue(d: LigneDemande, destinataires: { personneId: number; refuseLe: string | null }[], moi: number) {
	const recue = destinataires.some((x) => x.personneId === moi && x.refuseLe === null);
	if (!recue || (d.cibleId !== null && d.cibleId !== moi)) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Cette demande ne vous est pas adressée');
	if (d.etat !== 'attente') throw new DonneeInvalide(d.remplacantId === null ? 'Cette demande n’est plus ouverte' : 'Déjà prise par un collègue');
}

// Le geste « Tout » d'aujourd'hui, la demande lue. L'écriture exige des périodes inchangées : une partie prise entre-temps l'arrête.
export async function accepterLue(base: Base, d: LigneDemande, moi: number, ctx: Contexte, maintenant: string): Promise<'conclue' | 'a_valider'> {
	const id = d.id;
	const periodes = periodesDe(d.periodes);
	const date = d.debut.slice(0, 10);
	let manquantes: string[];
	if (d.genre === 'echange') {
		const periodesCible = periodesDe(d.periodesCible);
		const siennes = mesTranches(ctx, moi).flatMap((s) => s.tranches);
		const encoreSiennes = periodesCible.every((p) => siennes.some((t) => t.debut === p.debut && t.fin === p.fin && !t.prise));
		if (!encoreSiennes || !disponible(ctx, moi, periodes, id) || !disponible(ctx, d.demandeurId, periodesCible, id)) throw new DonneeInvalide('Échange impossible, l’un de vous n’est plus libre');
		manquantes = [...new Set([...manque(ctx, d.demandeurId, moi, date), ...manque(ctx, moi, d.demandeurId, periodesCible[0]!.debut.slice(0, 10))])];
	} else {
		if (d.genre !== 'remplacement') throw new DonneeInvalide('Demande inconnue');
		if (!disponible(ctx, moi, aCouvrir(ctx, d), id)) throw new DonneeInvalide('Vous n’êtes pas disponible sur ces périodes');
		manquantes = manque(ctx, d.demandeurId, moi, date);
	}
	const chefs = valideurs(ctx.chefs, d.equipeId, d.demandeurId, moi);
	if (d.court === 1) return accepterCourt(base, d, moi, ctx, manquantes, chefs, maintenant);
	const etat = manquantes.length > 0 ? 'a_valider' : 'conclue';
	// Deux acceptations à la même minute : seul celui qui l'a eue est annoncé.
	const si = sql`${decidee(id, etat, maintenant)} and exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${id} and ${demandeRemplacement.remplacantId} = ${moi})`;
	const texte = `${nomDe(ctx, moi)}, ${texteDe(ctx, d)}`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat, remplacantId: moi, manque: manquantes.length > 0 ? JSON.stringify(manquantes) : null, accepteeLe: maintenant, trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, 'attente'), eq(demandeRemplacement.periodes, d.periodes))),
		journalDemande(base, moi, 'accepter_remplacement', id, { etat, manque: manquantes }, maintenant),
		...avis(base, [d.demandeurId], id, 'acceptee', etat === 'a_valider' ? `${texte}, à valider par le chef de garde` : texte, url(id), maintenant, si),
		...avis(base, chefs, id, etat === 'a_valider' ? 'a_valider' : 'informe', etat === 'a_valider' ? `${texte}, il manque ${manquantes.join(', ')}` : `${nomDe(ctx, moi)} remplace ${nomDe(ctx, d.demandeurId)}, ${texteDe(ctx, d)}`, url(id), maintenant, si),
		// L'armement des gardes touchées, sur le contexte déjà lu.
		...(etat === 'conclue' ? gardesApresDemande(base, ctx, { ...d, etat, remplacantId: moi }, maintenant, si) : [])
	]);
	const [apres] = await base.select({ remplacantId: demandeRemplacement.remplacantId, etat: demandeRemplacement.etat }).from(demandeRemplacement).where(eq(demandeRemplacement.id, id));
	if (apres?.remplacantId !== moi) throw new DonneeInvalide(apres?.etat === 'attente' || (apres?.etat === 'conclue' && apres.remplacantId === null) ? 'Ces heures viennent d’être prises. Choisissez de nouveau' : 'Déjà prise par un collègue');
	return etat;
}

// Un remplacement court est conclu dès l'acceptation. Une aptitude contrôlée manque : le chef de garde le sait en urgence, et peut refuser avant le début.
async function accepterCourt(base: Base, d: LigneDemande, moi: number, ctx: Contexte, manquantes: string[], chefs: number[], maintenant: string): Promise<'conclue'> {
	const si = sql`${decidee(d.id, 'conclue', maintenant)} and exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.remplacantId} = ${moi})`;
	const texte = `${nomDe(ctx, moi)}, ${texteDe(ctx, d)}`;
	const auChef = `${nomDe(ctx, moi)} remplace ${nomDe(ctx, d.demandeurId)} ${texteDe(ctx, d)}`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'conclue', remplacantId: moi, manque: manquantes.length > 0 ? JSON.stringify(manquantes) : null, accepteeLe: maintenant, trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'attente'))),
		journalDemande(base, moi, 'accepter_remplacement', d.id, { etat: 'conclue', manque: manquantes }, maintenant),
		...avis(base, [d.demandeurId], d.id, 'acceptee', texte, url(d.id), maintenant, si),
		...(manquantes.length > 0
			? avis(base, chefs, d.id, 'informe', `${auChef}, il lui manque ${manquantes.join(', ')}`, url(d.id), maintenant, si, 'urgences')
			: avis(base, chefs, d.id, 'informe', auChef, url(d.id), maintenant, si)),
		...gardesApresDemande(base, ctx, { ...d, etat: 'conclue', remplacantId: moi }, maintenant, si)
	]);
	const [apres] = await base.select({ remplacantId: demandeRemplacement.remplacantId }).from(demandeRemplacement).where(eq(demandeRemplacement.id, d.id));
	if (apres?.remplacantId !== moi) throw new DonneeInvalide('Déjà prise par un collègue');
	return 'conclue';
}

// Refuser : une demande ciblée passe « refusée » (le demandeur peut l'ouvrir à tous) ; une demande ouverte disparaît pour soi.
// Envoyée à des collègues cochés : elle disparaît pour soi ; le dernier coché qui refuse la fait passer « refusée », comme une ciblée.
export async function refuserDemande(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, destinataires, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (!destinataires.some((x) => x.personneId === moi && x.refuseLe === null)) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Cette demande ne vous est pas adressée');
	const ecarter = base
		.update(destinataireRemplacement)
		.set({ refuseLe: maintenant })
		.where(and(eq(destinataireRemplacement.demandeId, id), eq(destinataireRemplacement.personneId, moi)));
	if (d.choisis !== null && d.etat === 'attente') {
		// Vérifié à l'écriture : deux refus à la même minute, un seul la fait passer « refusée ». Une partie en cours la garde ouverte :
		// ses heures doivent pouvoir revenir au reste si elle se libère (partage.ts).
		const plusPersonne = sql`not exists (select 1 from ${destinataireRemplacement} where ${destinataireRemplacement.demandeId} = ${id} and ${destinataireRemplacement.refuseLe} is null)
			and not exists (select 1 from demande_remplacement c where c.origine_id = ${id} and c.etat in ('a_valider', 'conclue'))`;
		const si = decidee(id, 'refusee', maintenant, moi);
		await base.batch([
			ecarter,
			base
				.update(demandeRemplacement)
				.set({ etat: 'refusee', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
				.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, 'attente'), isNotNull(demandeRemplacement.choisis), plusPersonne)),
			journalDemandeSi(base, moi, 'refuser_remplacement', id, { choisis: true }, maintenant, si),
			...avis(base, [d.demandeurId], id, 'refusee', `Les collègues choisis ont tous refusé, ${texteDe(ctx, d)}`, url(id), maintenant, si)
		]);
		return;
	}
	if (d.cibleId !== moi) {
		await base.batch([ecarter]);
		return;
	}
	if (d.etat !== 'attente') throw dejaTraitee();
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'refusee', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, 'attente'))),
		ecarter,
		journalDemande(base, moi, 'refuser_remplacement', id, {}, maintenant),
		...avis(base, [d.demandeurId], id, 'refusee', `${nomDe(ctx, moi)}, ${texteDe(ctx, d)}`, url(id), maintenant, decidee(id, 'refusee', maintenant))
	]);
}

// Le demandeur ouvre à tous une demande ciblée ou à des collègues cochés, refusée ou encore en attente : les disponibles la reçoivent.
export async function ouvrirATous(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, destinataires, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (d.demandeurId !== moi) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Ce n’est pas votre demande');
	if (d.genre !== 'remplacement' || (d.cibleId === null && d.choisis === null) || !['attente', 'refusee'].includes(d.etat)) throw dejaTraitee();
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	const deja = new Set(destinataires.map((x) => x.personneId));
	// Rien n'est envoyé si la cible a accepté entre-temps.
	const ouverteATous = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${id} and ${demandeRemplacement.etat} = 'attente' and ${demandeRemplacement.cibleId} is null and ${demandeRemplacement.choisis} is null)`;
	const nouveaux = disponibles(ctx, moi, aCouvrir(ctx, d), id)
		.map((a) => a.id)
		.filter((x) => !deja.has(x));
	// Un court ne se partage pas : seuls les disponibles sur toute la plage.
	const enPartie = d.court === 1 ? [] : libresEnPartie(ctx, moi, periodesDe(d.periodes), id).filter((x) => !deja.has(x.id));
	const texte = `${nomDe(ctx, moi)}, ${texteDe(ctx, d)}`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'attente', cibleId: null, choisis: null, trancheePar: null, trancheeLe: null })
			.where(and(eq(demandeRemplacement.id, id), inArray(demandeRemplacement.etat, ['attente', 'refusee']))),
		ecrireDestinataires(base, id, [...nouveaux, ...enPartie.map((x) => x.id)], ouverteATous),
		journalDemande(base, moi, 'ouvrir_remplacement', id, { destinataires: nouveaux.length + enPartie.length }, maintenant),
		...avis(base, nouveaux, id, 'recue', texte, URL_POUR_MOI, maintenant, ouverteATous, 'remplacements', d.court === 1),
		...avisEnPartie(base, enPartie, id, texte, maintenant, ouverteATous)
	]);
}

// Retour au départ, après un refus du chef ou un désistement : une demande ouverte attend un autre collègue (le remplaçant ne la revoit plus) ;
// une demande ciblée ou un échange passe « refusé ».
// Une demande ouverte est renvoyée à ses destinataires encore disponibles (sauf l'ancien remplaçant).
// `depuis` : les états d'où la demande repart (un refus du chef : seulement « à valider », pas une validation passée avant lui).
// Envoyée à des collègues cochés dont aucun ne reste : « refusée », comme une ciblée (le demandeur peut l'ouvrir à tous).
function rouvrir(base: Base, ctx: Contexte, d: LigneDemande, destinataires: { personneId: number; refuseLe: string | null }[], qui: number, motif: string | null, maintenant: string, depuis: EtatDemande[] = ['a_valider', 'conclue']) {
	const { etat, encore } = repart(ctx, d, destinataires);
	return [
		base
			.update(demandeRemplacement)
			.set({ etat, remplacantId: null, manque: null, accepteeLe: null, motif, trancheePar: `personne:${qui}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, d.id), inArray(demandeRemplacement.etat, depuis))),
		base
			.update(destinataireRemplacement)
			.set({ refuseLe: maintenant })
			.where(and(eq(destinataireRemplacement.demandeId, d.id), eq(destinataireRemplacement.personneId, d.remplacantId ?? 0))),
		...avis(base, encore, d.id, 'recue', `${nomDe(ctx, d.demandeurId)} est de nouveau sans remplaçant, ${texteDe(ctx, d)}`, URL_POUR_MOI, maintenant, rouverte(d, etat, maintenant, qui))
	] as const;
}

// Où repart une demande sans remplaçant, et qui la reçoit de nouveau : ses destinataires encore libres, sauf l'ancien remplaçant
// (aussi ceux qui ne sont libres que sur une partie, décision 0055).
function repart(ctx: Contexte, d: LigneDemande, destinataires: { personneId: number; refuseLe: string | null }[]): { etat: EtatDemande; encore: number[] } {
	if (d.origineId !== null) return { etat: 'annulee', encore: [] };
	if (d.genre !== 'remplacement' || d.cibleId !== null) return { etat: 'refusee', encore: [] };
	const periodes = aCouvrir(ctx, d);
	const encore = destinataires.filter((x) => x.refuseLe === null && x.personneId !== d.remplacantId && (disponible(ctx, x.personneId, periodes, d.id) || libresSur(ctx, x.personneId, periodesDe(d.periodes), d.id).length > 0)).map((x) => x.personneId);
	return { etat: d.choisis !== null && !destinataires.some((x) => x.refuseLe === null && x.personneId !== d.remplacantId) ? 'refusee' : 'attente', encore };
}

// Une partie prise qui se libère passe « annulée » ; ses heures retournent à la demande d'origine (partage.ts).
const rouverte = (d: LigneDemande, etat: EtatDemande, maintenant: string, par?: number) => decidee(d.id, etat, maintenant, par);

// Le remplaçant se désiste avant le début : le titulaire redevient responsable, il est prévenu, et la demande repart.
export async function desister(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, ctx, destinataires, origine, destinatairesOrigine } = await lireDemande(base, id, maintenant, reglage);
	if (d.remplacantId !== moi || !['a_valider', 'conclue'].includes(d.etat)) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Vous ne remplacez pas sur cette demande');
	if (d.genre === 'manoeuvre') throw new DonneeInvalide('Un échange de manœuvre ne se défait pas');
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	const texte = `${nomDe(ctx, moi)}, ${texteDe(ctx, d)}. Vous redevenez responsable.`;
	const { etat } = repart(ctx, d, destinataires);
	await base.batch([
		...(origine ? libererPartie(base, ctx, d, origine, destinatairesOrigine, moi, 'Désistement', maintenant, ['a_valider', 'conclue'], false) : rouvrir(base, ctx, d, destinataires, moi, 'Désistement', maintenant)),
		journalDemande(base, moi, 'desister_remplacement', id, {}, maintenant),
		// Un court commence dans peu de temps : le titulaire le sait en urgence.
		...avis(base, [d.demandeurId], id, 'desistement', texte, url(id), maintenant, rouverte(d, etat, maintenant), d.court === 1 ? 'urgences' : 'remplacements'),
		...avis(base, valideurs(ctx.chefs, d.equipeId, d.demandeurId, d.remplacantId), id, 'desistement', `${nomDe(ctx, moi)} ne remplace plus ${nomDe(ctx, d.demandeurId)}, ${texteDe(ctx, d)}`, url(id), maintenant, rouverte(d, etat, maintenant)),
		...(d.etat === 'conclue' ? gardesApresDemande(base, ctx, origine ? { ...d, etat: 'annulee' } : { ...d, etat: 'attente', remplacantId: null }, maintenant, rouverte(d, etat, maintenant)) : [])
	]);
	if (origine) await exigerTranchee(base, ctx, id, moi, maintenant, true);
}

// Une demande au chef encore à trancher, par l'un de ceux qui le peuvent. Un départ se tranche jusqu'à la fin de sa période.
function exigerAuChefOuvert(ctx: Contexte, d: LigneDemande, moi: number, maintenant: string) {
	exigerQuiTranche(ctx, d, moi);
	if (d.etat !== 'a_valider') throw dejaTraitee(ctx, d.trancheePar);
	if (finAuChef(d) <= maintenant.slice(0, 16)) throw new DonneeInvalide(d.auChef === 'partir' ? 'Période déjà finie' : 'Manœuvre déjà commencée');
}

// L'agent annule sa demande au chef tant qu'elle n'est pas tranchée ; les chefs le savent.
async function annulerAuChef(base: Base, ctx: Contexte, d: LigneDemande, moi: number, maintenant: string) {
	if (d.demandeurId !== moi) throw new DonneeInvalide('Seul l’agent annule sa demande. Refusez-la');
	if (d.etat !== 'a_valider') throw dejaTraitee(ctx, d.trancheePar);
	if (finAuChef(d) <= maintenant.slice(0, 16)) throw new DonneeInvalide('Période déjà finie');
	const si = decidee(d.id, 'annulee', maintenant, moi);
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'a_valider'))),
		journalDemandeSi(base, moi, 'annuler_au_chef', d.id, {}, maintenant, si),
		...avis(base, quiTranche(ctx.chefs, d), d.id, 'annulee', `${nomDe(ctx, moi)} a annulé sa demande`, url(d.id), maintenant, si, 'remplacements', false, undefined, d.auChef)
	]);
	await exigerTranchee(base, ctx, d.id, moi, maintenant);
}

function exigerValideur(ctx: Contexte, d: LigneDemande, moi: number) {
	if (!valideurs(ctx.chefs, d.equipeId, d.demandeurId, d.remplacantId).includes(moi)) throw new RefusDroit('VALIDER_REMPLACEMENT', d.equipeId === null ? { type: 'centre' } : { type: 'equipe', id: d.equipeId }, 'Réservé au chef de garde');
}

export async function valider(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (d.auChef !== null) {
		exigerAuChefOuvert(ctx, d, moi, maintenant);
		await accorder(base, ctx, d, moi, maintenant);
		return exigerTranchee(base, ctx, id, moi, maintenant);
	}
	exigerValideur(ctx, d, moi);
	if (d.etat !== 'a_valider') throw dejaTraitee(ctx, d.trancheePar);
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	const si = decidee(id, 'conclue', maintenant, moi);
	const texte = `${nomDe(ctx, d.remplacantId)} remplace ${nomDe(ctx, d.demandeurId)}, ${texteDe(ctx, d)}`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'conclue', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, 'a_valider'))),
		journalDemandeSi(base, moi, 'valider_remplacement', id, {}, maintenant, si),
		...avis(base, [d.demandeurId, d.remplacantId!], id, 'validee', texte, url(id), maintenant, si),
		...gardesApresDemande(base, ctx, { ...d, etat: 'conclue' }, maintenant, si)
	]);
	await exigerTranchee(base, ctx, id, moi, maintenant);
}

// Le chef refuse : la demande repart comme au départ, le remplaçant et le demandeur sont prévenus.
export async function refuserValidation(base: Base, acteur: Acteur, id: number, motif: string | null, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, ctx, destinataires, origine, destinatairesOrigine } = await lireDemande(base, id, maintenant, reglage);
	if (d.auChef !== null) {
		exigerAuChefOuvert(ctx, d, moi, maintenant);
		const mot = motDe(motif);
		const [man] = d.manoeuvreId === null ? [] : await base.select({ theme: manoeuvre.theme }).from(manoeuvre).where(eq(manoeuvre.id, d.manoeuvreId));
		await base.batch(ecrituresRefus(base, ctx, d, moi, mot, man?.theme ?? null, maintenant));
		return exigerTranchee(base, ctx, id, moi, maintenant);
	}
	exigerValideur(ctx, d, moi);
	if (d.etat !== 'a_valider') throw dejaTraitee(ctx, d.trancheePar);
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	const propre = motDe(motif);
	const texte = [`${nomDe(ctx, d.remplacantId)} ne remplacera pas ${nomDe(ctx, d.demandeurId)}`, texteDe(ctx, d), ...(propre ? [propre] : [])].join(', ');
	const si = rouverte(d, repart(ctx, d, destinataires).etat, maintenant, moi);
	await base.batch([
		...(origine
			? libererPartie(base, ctx, d, origine, destinatairesOrigine, moi, propre ?? 'Refusé par le chef de garde', maintenant, ['a_valider'], true)
			: rouvrir(base, ctx, d, destinataires, moi, propre ?? 'Refusé par le chef de garde', maintenant, ['a_valider'])),
		journalDemandeSi(base, moi, 'refuser_validation', id, {}, maintenant, si),
		...avis(base, [d.demandeurId], id, 'refus_chef', texte, url(id), maintenant, si),
		// Le remplaçant écarté ne voit plus la demande : son avis mène à « Pour moi ».
		...avis(base, [d.remplacantId!], id, 'refus_chef', texte, URL_POUR_MOI, maintenant, si)
	]);
	await exigerTranchee(base, ctx, id, moi, maintenant, origine !== null);
}

// Remplacement court conclu : le demandeur, ou le chef de garde si une aptitude contrôlée manque, refuse le remplaçant avant le début.
// Le titulaire reste d'astreinte ; la demande est close (« annulée », avec le motif) et ne repart pas d'elle-même.
export async function refuserApresCoup(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (d.court !== 1 || d.etat !== 'conclue' || d.remplacantId === null) throw dejaTraitee(ctx, d.trancheePar);
	const parLeDemandeur = d.demandeurId === moi;
	if (!parLeDemandeur) {
		exigerValideur(ctx, d, moi);
		if (d.manque === null) throw new RefusDroit('VALIDER_REMPLACEMENT', d.equipeId === null ? { type: 'centre' } : { type: 'equipe', id: d.equipeId }, 'Rien ne manque au remplaçant');
	}
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	const quoi = parLeDemandeur ? 'refusee' : 'refus_chef';
	const si = decidee(id, 'annulee', maintenant, moi);
	const auRemplacant = `${parLeDemandeur ? nomDe(ctx, moi) : 'Le chef de garde'} refuse votre remplacement, ${texteDe(ctx, d)}`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', motif: parLeDemandeur ? 'Refusé par le demandeur' : 'Refusé par le chef de garde', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, 'conclue'))),
		journalDemandeSi(base, moi, 'refuser_apres_coup', id, { parLeDemandeur }, maintenant, si),
		...avis(base, [d.remplacantId], id, quoi, auRemplacant, url(id), maintenant, si, 'urgences'),
		...(parLeDemandeur ? [] : avis(base, [d.demandeurId], id, quoi, `${nomDe(ctx, d.remplacantId)} ne vous remplacera pas ${texteDe(ctx, d)}. Vous restez d’astreinte.`, url(id), maintenant, si, 'urgences')),
		// Les chefs qui l'avaient appris : en urgence s'ils l'avaient su en urgence (une aptitude manquait).
		...avis(base, valideurs(ctx.chefs, d.equipeId, d.demandeurId, d.remplacantId).filter((x) => x !== moi), id, quoi, `${nomDe(ctx, d.remplacantId)} ne remplace plus ${nomDe(ctx, d.demandeurId)} ${texteDe(ctx, d)}, refusé par ${parLeDemandeur ? 'le demandeur' : 'le chef de garde'}`, url(id), maintenant, si, d.manque !== null ? 'urgences' : 'remplacements'),
		...gardesApresDemande(base, ctx, { ...d, etat: 'annulee' }, maintenant, si)
	]);
	await exigerTranchee(base, ctx, id, moi, maintenant);
}

// Annuler : le demandeur tant que personne n'a accepté ; un valideur, à tout moment avant le début.
export async function annulerDemande(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = moiDe(acteur);
	exigerDateHeure(maintenant, 'Date');
	const { d, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (d.auChef !== null) return annulerAuChef(base, ctx, d, moi, maintenant);
	const parLeDemandeur = d.demandeurId === moi && ['attente', 'refusee'].includes(d.etat);
	// Entièrement partagée : chaque partie prise s'annule à part.
	if (d.etat === 'conclue' && d.remplacantId === null && d.genre === 'remplacement') throw new DonneeInvalide(d.demandeurId === moi ? 'Tout est pris. Demandez aux remplaçants de se désister' : 'Tout est pris. Annulez les parties une par une');
	if (!parLeDemandeur) {
		if (d.demandeurId === moi && ['a_valider', 'conclue'].includes(d.etat)) throw new DonneeInvalide('Déjà acceptée. Demandez au remplaçant de se désister');
		exigerValideur(ctx, d, moi);
	}
	if (!['attente', 'refusee', 'a_valider', 'conclue'].includes(d.etat)) throw dejaTraitee(ctx, d.trancheePar);
	if (d.genre === 'manoeuvre' && d.etat === 'conclue') throw new DonneeInvalide('Un échange de manœuvre conclu ne s’annule pas');
	if (d.court === 1 && d.etat === 'conclue') throw new DonneeInvalide('Un remplacement court conclu ne s’annule pas. Refusez le remplaçant');
	if (commencee(d, maintenant)) throw new DonneeInvalide('Période déjà commencée');
	const prevenus = [...new Set([...(parLeDemandeur ? [] : [d.demandeurId]), ...(d.remplacantId !== null && ['a_valider', 'conclue'].includes(d.etat) ? [d.remplacantId] : []), ...(d.cibleId !== null && d.etat === 'attente' ? [d.cibleId] : [])])].filter((x) => x !== moi);
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, d.etat))),
		journalDemandeSi(base, moi, 'annuler_remplacement', id, { parLeDemandeur }, maintenant, decidee(id, 'annulee', maintenant, moi)),
		...avis(base, prevenus, id, 'annulee', `${parLeDemandeur ? nomDe(ctx, moi) : 'Le chef'} a annulé la demande, ${texteDe(ctx, d)}`, url(id), maintenant, decidee(id, 'annulee', maintenant, moi)),
		...(d.etat === 'conclue' ? gardesApresDemande(base, ctx, { ...d, etat: 'annulee' }, maintenant, decidee(id, 'annulee', maintenant, moi)) : []),
		// Une partie annulée par un chef ne revient pas au reste ; la demande partagée sans plus aucune partie est close.
		...(d.origineId !== null ? [fermerOrigines(base, maintenant)] : [])
	]);
	await exigerTranchee(base, ctx, id, moi, maintenant);
}

