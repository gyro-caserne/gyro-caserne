import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { instruction, type Base } from '../base.ts';
import type { Acteur } from '../droits.ts';
import { DonneeInvalide, RefusDroit } from '../erreurs.ts';
import { ligneJournalSi } from '../journal.ts';
import { RAISONS_DEPART, type AuChef, type RaisonDepart } from '../listes.ts';
import type { Convocation } from '../murs.ts';
import { convoque, equipeLe } from '../planning/annee.ts';
import type { Periode, Reglage } from '../planning/calendrier.ts';
import { ecrituresGardes, gardesApresDemande } from '../gardes/ecritures.ts';
import { gardesDe } from '../gardes/calcul.ts';
import { demandeRemplacement, manoeuvre, personne, publication, reponseEvenement } from '../schema.ts';
import { avis } from './avis.ts';
import { engagesDe, exigerCreneau, lireContexte, periodesDe, quiTranche, type Contexte, type LigneDemande } from './contexte.ts';
import { dejaTraitee, equipeDe, exigerDebutCourt, exigerDemander, exigerPlageCourte, exigerTranches, lireDemande, lireManoeuvres, motDe, nomDe, type ManoeuvreLue } from './demandes.ts';
import { soustraire, texteDemande } from './tranches.ts';

// Les demandes au chef, sans remplaçant (décision 0058) : partir d'une garde, quitter une manœuvre, demander à la rejoindre.
// Créées « à valider », sans destinataire ; le premier chef qui répond tranche (valider, refuserValidation : demandes.ts).

const URL_A_VALIDER = '/remplacements?onglet=a-valider';
const derniere = sql<number>`(select max(${demandeRemplacement.id}) from ${demandeRemplacement})`;
const url = (id: number) => `/remplacements/${id}`;

export function exigerRaison(raison: unknown): RaisonDepart {
	if (!(RAISONS_DEPART as readonly unknown[]).includes(raison)) throw new DonneeInvalide('Choisissez un motif');
	return raison as RaisonDepart;
}

// Ce que dit une demande au chef, sans le motif : « nuit du lundi 9 novembre », « manœuvre « Secourisme » ».
export function texteAuChef(d: { auChef: string | null; periodes: string; creneau: number | null }, theme: string | null = null): string {
	if (d.auChef === 'partir') return texteDemande(periodesDe(d.periodes), d.creneau === 1);
	return `manœuvre « ${theme ?? ''} »`;
}
const QUOI: Record<AuChef, string> = { partir: 'part sans remplaçant', quitter: 'demande à quitter la', rejoindre: 'demande à rejoindre la' };
const phrase = (ctx: Contexte, auChef: AuChef, moi: number, texte: string, raison: string | null) => [`${nomDe(ctx, moi)} ${QUOI[auChef]}${auChef === 'partir' ? ',' : ''} ${texte}`, ...(raison ? [raison] : [])].join(', ');

// L'insertion de la demande et ce qui l'accompagne (journal, avis aux chefs), à écrire dans un batch ; `si` : seulement si cela tient.
function ecrireDemande(base: Base, ctx: Contexte, moi: number, d: { auChef: AuChef; periodes: Periode[]; creneau: boolean; manoeuvreId: number | null; equipeId: number | null; debut: string; mot: string | null; raison: string | null; texte: string }, maintenant: string, si: SQL = sql`1`): BatchItem<'sqlite'>[] {
	const genre = d.auChef === 'partir' ? 'remplacement' : 'manoeuvre';
	const chefs = quiTranche(ctx.chefs, { equipeId: d.equipeId, demandeurId: moi });
	const creee = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${derniere} and ${demandeRemplacement.demandeurId} = ${moi} and ${demandeRemplacement.creeLe} = ${maintenant} and ${demandeRemplacement.auChef} = ${d.auChef})`;
	return [
		instruction(
			base,
			sql`insert into ${demandeRemplacement} (genre, au_chef, creneau, demandeur_id, periodes, manoeuvre_id, equipe_id, debut, mot, raison, etat, cree_le)
				select ${genre}, ${d.auChef}, ${d.creneau ? 1 : null}, ${moi}, ${JSON.stringify(d.periodes)}, ${d.manoeuvreId}, ${d.equipeId}, ${d.debut}, ${d.mot}, ${d.raison}, 'a_valider', ${maintenant} where ${si}`
		),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: `demander_au_chef_${d.auChef}`, cibleType: 'demande_remplacement', cibleId: derniere, details: { chefs: chefs.length } }, maintenant, creee),
		...avis(base, chefs, derniere, 'a_valider', phrase(ctx, d.auChef, moi, d.texte, d.raison), URL_A_VALIDER, maintenant, creee, 'remplacements', false, undefined, d.auChef)
	];
}

async function idCreee(base: Base, moi: number, maintenant: string): Promise<number> {
	const [l] = await base.select({ id: demandeRemplacement.id }).from(demandeRemplacement).where(and(eq(demandeRemplacement.demandeurId, moi), eq(demandeRemplacement.creeLe, maintenant), sql`${demandeRemplacement.auChef} is not null`)).orderBy(sql`${demandeRemplacement.id} desc`).limit(1);
	if (!l) throw new DonneeInvalide('La demande vient de changer. Réessayez');
	return l.id;
}

type Duree = { periodes?: Periode[]; creneau?: { debut: unknown; fin: unknown }; court?: { debut: unknown; duree: number } };

// Partir sans remplaçant : une ou plusieurs gardes, un créneau ou quelques heures de son astreinte (les mêmes règles que le remplacement).
export async function partirSansRemplacant(base: Base, acteur: Acteur, d: Duree & { raison: unknown; precision?: string | null }, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const raison = exigerRaison(d.raison);
	const mot = motDe(d.precision);
	if (d.court) exigerDebutCourt(d.court.debut, maintenant);
	const ctx = await lireContexte(base, maintenant, reglage, d.court !== undefined);
	const periodes = d.court ? [exigerPlageCourte(ctx, moi, { debut: d.court.debut as string, duree: d.court.duree })] : d.creneau ? [exigerCreneau(ctx, moi, d.creneau)] : exigerTranches(ctx, moi, d.periodes ?? []);
	const parHeures = d.court !== undefined || d.creneau !== undefined;
	const texte = texteDemande(periodes, parHeures);
	await base.batch(ecrireDemande(base, ctx, moi, { auChef: 'partir', periodes, creneau: parHeures, manoeuvreId: null, equipeId: equipeDe(ctx, moi, periodes[0]!), debut: periodes[0]!.debut, mot, raison, texte }, maintenant) as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
	return idCreee(base, moi, maintenant);
}

// Une demande de remplacement restée sans preneur devient la demande au chef : elle est close, ses périodes passent à la nouvelle.
export async function partirApresDemande(base: Base, acteur: Acteur, id: number, d: { raison: unknown; precision?: string | null }, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const { d: lue, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (lue.demandeurId !== moi) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Ce n’est pas votre demande');
	const raison = exigerRaison(d.raison);
	const mot = motDe(d.precision);
	if (!sansPreneur(lue, maintenant)) throw new DonneeInvalide('Cette demande n’est plus sans preneur');
	const periodes = periodesDe(lue.periodes);
	const parHeures = lue.creneau === 1 || lue.court === 1;
	const close = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${id} and ${demandeRemplacement.etat} = 'annulee' and ${demandeRemplacement.trancheeLe} = ${maintenant} and ${demandeRemplacement.trancheePar} = ${`personne:${moi}`})`;
	await base.batch([
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, id), eq(demandeRemplacement.etat, lue.etat), eq(demandeRemplacement.periodes, lue.periodes))),
		...ecrireDemande(base, ctx, moi, { auChef: 'partir', periodes, creneau: parHeures, manoeuvreId: null, equipeId: lue.equipeId, debut: periodes[0]!.debut, mot, raison, texte: texteDemande(periodes, parHeures) }, maintenant, close)
	]);
	const [apres] = await base.select({ etat: demandeRemplacement.etat }).from(demandeRemplacement).where(eq(demandeRemplacement.id, id));
	if (apres?.etat !== 'annulee') throw new DonneeInvalide('Cette demande vient de changer. Réessayez');
	return idCreee(base, moi, maintenant);
}

// Sans preneur : une demande de remplacement à soi, en attente ou refusée, dont rien n'est pris, pas commencée.
export const sansPreneur = (d: LigneDemande, maintenant: string) =>
	d.genre === 'remplacement' && d.auChef === null && d.origineId === null && d.periodesDemandees === null && ['attente', 'refusee'].includes(d.etat) && d.debut > maintenant.slice(0, 16);

const convocationDe = (m: ManoeuvreLue) => JSON.parse(m.convoques) as Convocation;
const estConvoqueA = (ctx: Contexte, m: ManoeuvreLue, id: number) => {
	const c = convocationDe(m);
	return c === 'tous' || convoque(c, equipeLe(ctx.affectations.filter((a) => a.personneId === id), m.debut.slice(0, 10)), id);
};
// L'équipe dont le chef de garde tranche : la sienne s'il quitte, la première convoquée s'il rejoint ; aucune pour tout le centre.
function equipeDeLaManoeuvre(ctx: Contexte, m: ManoeuvreLue, moi: number, sens: 'quitter' | 'rejoindre'): number | null {
	const c = convocationDe(m);
	if (c === 'tous') return null;
	if (sens === 'quitter') return equipeLe(ctx.affectations.filter((a) => a.personneId === moi), m.debut.slice(0, 10));
	return (Array.isArray(c) ? c : c.equipes)[0] ?? null;
}

// Quitter une manœuvre où l'on est convoqué (motif), ou demander à rejoindre une manœuvre où on ne l'est pas (sans motif).
export async function demanderManoeuvreAuChef(base: Base, acteur: Acteur, d: { manoeuvreId: number; sens: 'quitter' | 'rejoindre'; raison?: unknown; precision?: string | null }, maintenant: string, reglage: Reglage): Promise<number> {
	const moi = await exigerDemander(base, acteur, maintenant);
	if (d.sens !== 'quitter' && d.sens !== 'rejoindre') throw new DonneeInvalide('Demande inconnue');
	const raison = d.sens === 'quitter' ? exigerRaison(d.raison) : null;
	const mot = d.sens === 'quitter' ? motDe(d.precision) : null;
	const [ctx, manoeuvres] = await Promise.all([lireContexte(base, maintenant, reglage), lireManoeuvres(base, maintenant)]);
	const m = manoeuvres.find((x) => x.id === d.manoeuvreId);
	if (!m) throw new DonneeInvalide('Manœuvre inconnue, passée ou annulée');
	const convoque = estConvoqueA(ctx, m, moi);
	if (d.sens === 'quitter' && !convoque) throw new DonneeInvalide('Vous n’êtes pas convoqué à cette manœuvre');
	if (d.sens === 'rejoindre' && convoque) throw new DonneeInvalide('Vous êtes déjà convoqué à cette manœuvre');
	// Tout le centre reste convoqué : celui qui la quitte est noté absent dans sa publication, qui doit donc exister.
	if (d.sens === 'quitter' && convocationDe(m) === 'tous') {
		if (m.publicationId === null) throw new DonneeInvalide('Cette manœuvre n’est pas encore annoncée. Revenez quand elle le sera');
		if (ctx.demandes.some((x) => x.auChef === 'quitter' && x.etat === 'conclue' && x.demandeurId === moi && x.manoeuvreId === m.id)) throw new DonneeInvalide('Vous êtes déjà noté absent à cette manœuvre');
	}
	if (ctx.demandes.some((x) => x.auChef !== null && x.etat === 'a_valider' && x.demandeurId === moi && x.manoeuvreId === m.id)) throw new DonneeInvalide('Demande déjà envoyée pour cette manœuvre');
	await base.batch(ecrireDemande(base, ctx, moi, { auChef: d.sens, periodes: [], creneau: false, manoeuvreId: m.id, equipeId: equipeDeLaManoeuvre(ctx, m, moi, d.sens), debut: m.debut, mot, raison, texte: `manœuvre « ${m.theme} »` }, maintenant) as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
	return idCreee(base, moi, maintenant);
}

// Pour l'écran : mes manœuvres à venir (à quitter) et les autres, hors tout le centre (à rejoindre) ; `demandee` : une demande attend le chef.
export async function manoeuvresAuChef(base: Base, acteur: Acteur, maintenant: string, reglage: Reglage) {
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	const moi = acteur.id;
	const [ctx, manoeuvres] = await Promise.all([lireContexte(base, maintenant, reglage), lireManoeuvres(base, maintenant)]);
	const enCours = (m: ManoeuvreLue) => ctx.demandes.find((x) => x.auChef !== null && x.etat === 'a_valider' && x.demandeurId === moi && x.manoeuvreId === m.id)?.id ?? null;
	const vue = (m: ManoeuvreLue) => ({ id: m.id, debut: m.debut, theme: m.theme, tous: convocationDe(m) === 'tous', demandee: enCours(m) !== null, demandeId: enCours(m) });
	const triees = [...manoeuvres].sort((a, b) => a.debut.localeCompare(b.debut));
	return { miennes: triees.filter((m) => estConvoqueA(ctx, m, moi)).map(vue), autres: triees.filter((m) => !estConvoqueA(ctx, m, moi)).map(vue) };
}

// Le chef qui tranche doit être l'un de ceux qui le peuvent.
export function exigerQuiTranche(ctx: Contexte, d: LigneDemande, moi: number) {
	if (!quiTranche(ctx.chefs, d).includes(moi)) throw new RefusDroit('VALIDER_REMPLACEMENT', d.equipeId === null ? { type: 'centre' } : { type: 'equipe', id: d.equipeId }, 'Réservé au chef de garde, au chef de centre et à l’adjoint');
}

// La fin d'une demande au chef : la fin de sa dernière période pour un départ (elle reste ouverte jusque-là), le début d'une manœuvre sinon.
export const finAuChef = (d: { auChef: string | null; periodes: string; debut: string }) => (d.auChef === 'partir' ? periodesDe(d.periodes).reduce((f, p) => (p.fin > f ? p.fin : f), d.debut) : d.debut);

// Les périodes d'un départ accordé en cours : à partir de maintenant.
export const aPartirDe = (periodes: Periode[], m: string) => periodes.filter((p) => p.fin > m).map((p) => (p.debut < m ? { debut: m, fin: p.fin } : p));

const tranchee = (id: number, etat: string, maintenant: string, moi: number) =>
	sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${id} and ${demandeRemplacement.etat} = ${etat} and ${demandeRemplacement.trancheeLe} = ${maintenant} and ${demandeRemplacement.trancheePar} = ${`personne:${moi}`})`;

// Accord : le départ vaut à partir de maintenant (l'armement des gardes touchées est refait) ; la convocation change pour une manœuvre.
export async function accorder(base: Base, ctx: Contexte, d: LigneDemande, moi: number, maintenant: string): Promise<void> {
	const m = maintenant.slice(0, 16);
	const si = tranchee(d.id, 'conclue', maintenant, moi);
	const decidee = and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'a_valider'));
	const fixer = { etat: 'conclue' as const, trancheePar: `personne:${moi}`, trancheeLe: maintenant };
	if (d.auChef === 'partir') {
		const periodes = aPartirDe(periodesDe(d.periodes), m);
		if (periodes.length === 0) throw new DonneeInvalide('Période déjà finie');
		// Coupée à maintenant : dite par ses heures, comme un créneau.
		const coupee = periodes[0]!.debut !== periodesDe(d.periodes)[0]!.debut;
		const apres = { ...d, ...fixer, periodes: JSON.stringify(periodes), debut: periodes[0]!.debut, creneau: coupee ? 1 : d.creneau };
		await base.batch([
			base.update(demandeRemplacement).set({ ...fixer, periodes: apres.periodes, debut: apres.debut, creneau: apres.creneau }).where(decidee),
			ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'accorder_au_chef', cibleType: 'demande_remplacement', cibleId: d.id }, maintenant, si),
			...avis(base, [d.demandeurId], d.id, 'validee', `${nomDe(ctx, moi)} accepte, ${texteDemande(periodes, apres.creneau === 1)}. Vous n’êtes plus prévu.`, url(d.id), maintenant, si, 'remplacements', false, undefined, d.auChef),
			...gardesApresDemande(base, ctx, apres, maintenant, si)
		]);
		return;
	}
	const man = (await lireManoeuvres(base, maintenant)).find((x) => x.id === d.manoeuvreId);
	if (!man) throw new DonneeInvalide('Manœuvre passée ou annulée');
	const quitter = d.auChef === 'quitter';
	if (estConvoqueA(ctx, man, d.demandeurId) !== quitter) throw new DonneeInvalide(quitter ? 'Déjà plus convoqué à cette manœuvre' : 'Déjà convoqué à cette manœuvre');
	const avant = convocationDe(man);
	const convoques = avant === 'tous' ? null : JSON.stringify(quitter ? retirer(avant, d.demandeurId) : ajouter(avant, d.demandeurId));
	const inchangee = sql`exists (select 1 from ${manoeuvre} where ${manoeuvre.id} = ${man.id} and ${manoeuvre.convoques} = ${man.convoques})`;
	// Tout le centre reste convoqué : celui qui la quitte est noté absent.
	const reponse = quitter ? (avant === 'tous' ? 'absent' : null) : 'present';
	await base.batch([
		base.update(demandeRemplacement).set(fixer).where(and(decidee, inchangee)),
		...(convoques === null ? [] : [base.update(manoeuvre).set({ convoques }).where(and(eq(manoeuvre.id, man.id), si))]),
		...(man.publicationId === null
			? []
			: [
					...(convoques === null ? [] : [base.update(publication).set({ convoques }).where(and(eq(publication.id, man.publicationId), si))]),
					base.delete(reponseEvenement).where(and(eq(reponseEvenement.publicationId, man.publicationId), inArray(reponseEvenement.personneId, [d.demandeurId]), si)),
					...(reponse === null
						? []
						: [
								base.insert(reponseEvenement).select(
									base
										.select({ publicationId: sql<number>`${man.publicationId}`.as('publication_id'), personneId: personne.id, reponse: sql<'present' | 'absent'>`${reponse}`.as('reponse') })
										.from(personne)
										.where(and(eq(personne.id, d.demandeurId), si))
								)
							])
				]),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'accorder_au_chef', cibleType: 'demande_remplacement', cibleId: d.id }, maintenant, si),
		...avis(base, [d.demandeurId], d.id, 'validee', `${nomDe(ctx, moi)} accepte, ${quitter ? 'vous n’êtes plus convoqué à' : 'vous êtes convoqué à'} la manœuvre « ${man.theme} »`, url(d.id), maintenant, si, 'remplacements', false, undefined, d.auChef)
	]);
	const [apres] = await base.select({ etat: demandeRemplacement.etat, par: demandeRemplacement.trancheePar }).from(demandeRemplacement).where(eq(demandeRemplacement.id, d.id));
	if (apres?.etat === 'a_valider') throw new DonneeInvalide('La convocation vient de changer. Réessayez');
}

// Refus : rien ne change, l'agent est prévenu (avec le mot du chef s'il en a laissé un).
export function ecrituresRefus(base: Base, ctx: Contexte, d: LigneDemande, moi: number, mot: string | null, theme: string | null, maintenant: string) {
	const si = tranchee(d.id, 'refusee', maintenant, moi);
	const suite = d.auChef === 'partir' ? 'Vous restez prévu.' : d.auChef === 'quitter' ? 'Vous restez convoqué.' : 'Vous n’êtes pas convoqué.';
	return [
		base
			.update(demandeRemplacement)
			.set({ etat: 'refusee', motif: mot, trancheePar: `personne:${moi}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'a_valider'))),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'refuser_au_chef', cibleType: 'demande_remplacement', cibleId: d.id }, maintenant, si),
		...avis(base, [d.demandeurId], d.id, 'refus_chef', [`${nomDe(ctx, moi)} refuse, ${texteAuChef(d, theme)}`, ...(mot ? [mot] : [])].join(', ') + `. ${suite}`, url(d.id), maintenant, si, 'remplacements', false, undefined, d.auChef)
	] as const;
}

// L'un retiré de la convocation, ou ajouté.
export function retirer(c: Exclude<Convocation, 'tous'>, id: number): Convocation {
	const x = Array.isArray(c) ? { equipes: c, ajoutes: [] as number[], retires: [] as number[] } : c;
	return { equipes: x.equipes, ajoutes: x.ajoutes.filter((a) => a !== id), retires: x.ajoutes.includes(id) ? x.retires : [...x.retires.filter((r) => r !== id), id] };
}
export function ajouter(c: Exclude<Convocation, 'tous'>, id: number): Convocation {
	const x = Array.isArray(c) ? { equipes: c, ajoutes: [] as number[], retires: [] as number[] } : c;
	return { equipes: x.equipes, ajoutes: x.retires.includes(id) ? x.ajoutes : [...x.ajoutes.filter((a) => a !== id), id], retires: x.retires.filter((r) => r !== id) };
}

export const MOTIF_REVENU = 'Revenu finalement';

// « Je reviens finalement » : possible sur un départ accordé pas fini, ou une manœuvre quittée pas commencée.
export const peutRevenir = (d: LigneDemande, moi: number, maintenant: string) =>
	d.demandeurId === moi && d.etat === 'conclue' && d.motif === null && ((d.auChef === 'partir' && finAuChef(d) > maintenant.slice(0, 16)) || (d.auChef === 'quitter' && d.debut > maintenant.slice(0, 16)));

// L'agent revient, sans demander : prévu de nouveau sur ce qui reste de la période (à partir de maintenant si elle est commencée),
// ou convoqué de nouveau à la manœuvre. L'armement des gardes rendues est recalculé ; les chefs qui tranchent sont prévenus.
export async function revenir(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const m = maintenant.slice(0, 16);
	const { d, ctx } = await lireDemande(base, id, maintenant, reglage);
	if (d.demandeurId !== moi) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Ce n’est pas votre demande');
	if (d.etat !== 'conclue' || d.motif !== null || (d.auChef !== 'partir' && d.auChef !== 'quitter')) throw new DonneeInvalide('Rien à revenir sur cette demande');
	const chefs = quiTranche(ctx.chefs, d);
	const fait = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.motif} = ${MOTIF_REVENU} and ${demandeRemplacement.trancheeLe} = ${maintenant})`;
	const encore = and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'conclue'), sql`${demandeRemplacement.motif} is null`);
	const journal = ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'revenir_au_chef', cibleType: 'demande_remplacement', cibleId: d.id }, maintenant, fait);
	if (d.auChef === 'partir') {
		const periodes = periodesDe(d.periodes);
		if (finAuChef(d) <= m) throw new DonneeInvalide('Période déjà finie');
		const rendues = periodes.filter((p) => p.fin > m).map((p) => (p.debut < m ? { debut: m, fin: p.fin } : p));
		// Ce qui est passé reste un départ ; rien de passé : la demande est close.
		const gardees = soustraire(periodes, rendues);
		const apres: LigneDemande = gardees.length > 0 ? { ...d, periodes: JSON.stringify(gardees), creneau: 1, motif: MOTIF_REVENU } : { ...d, etat: 'annulee', motif: MOTIF_REVENU };
		const demandes = [...ctx.demandes.filter((x) => x.id !== d.id), apres];
		const ctxApres: Contexte = { ...ctx, demandes, engages: engagesDe(demandes) };
		await base.batch([
			base
				.update(demandeRemplacement)
				.set(gardees.length > 0 ? { periodes: apres.periodes, creneau: 1, motif: MOTIF_REVENU, trancheePar: `personne:${moi}`, trancheeLe: maintenant } : { etat: 'annulee', motif: MOTIF_REVENU, trancheePar: `personne:${moi}`, trancheeLe: maintenant })
				.where(encore),
			journal,
			...avis(base, chefs, d.id, 'informe', `${nomDe(ctx, moi)} revient finalement, ${texteDemande(rendues, d.creneau === 1 || gardees.length > 0)}`, url(d.id), maintenant, fait, 'remplacements', false, rendues, d.auChef),
			...ecrituresGardes(base, ctx, gardesDe(ctxApres, rendues), maintenant, fait)
		]);
	} else {
		const man = (await lireManoeuvres(base, maintenant)).find((x) => x.id === d.manoeuvreId);
		if (!man) throw new DonneeInvalide('Manœuvre déjà commencée');
		const avant = convocationDe(man);
		if (avant !== 'tous' && estConvoqueA(ctx, man, moi)) throw new DonneeInvalide('Déjà convoqué à cette manœuvre');
		const convoques = avant === 'tous' ? null : JSON.stringify(ajouter(avant, moi));
		const inchangee = sql`exists (select 1 from ${manoeuvre} where ${manoeuvre.id} = ${man.id} and ${manoeuvre.convoques} = ${man.convoques})`;
		await base.batch([
			base.update(demandeRemplacement).set({ etat: 'annulee', motif: MOTIF_REVENU, trancheePar: `personne:${moi}`, trancheeLe: maintenant }).where(and(encore, inchangee)),
			...(convoques === null ? [] : [base.update(manoeuvre).set({ convoques }).where(and(eq(manoeuvre.id, man.id), fait))]),
			...(man.publicationId === null
				? []
				: [
						...(convoques === null ? [] : [base.update(publication).set({ convoques }).where(and(eq(publication.id, man.publicationId), fait))]),
						// Sa réponse « absent » de tout le centre s'efface : il répondra lui-même.
						base.delete(reponseEvenement).where(and(eq(reponseEvenement.publicationId, man.publicationId), eq(reponseEvenement.personneId, moi), fait))
					]),
			journal,
			...avis(base, chefs, d.id, 'informe', `${nomDe(ctx, moi)} revient finalement à la manœuvre « ${man.theme} »`, url(d.id), maintenant, fait, 'remplacements', false, undefined, d.auChef)
		]);
	}
	const [apres] = await base.select({ motif: demandeRemplacement.motif, le: demandeRemplacement.trancheeLe }).from(demandeRemplacement).where(eq(demandeRemplacement.id, d.id));
	if (apres?.motif !== MOTIF_REVENU || apres.le !== maintenant) throw d.auChef === 'quitter' ? new DonneeInvalide('La convocation vient de changer. Réessayez') : dejaTraitee();
}
