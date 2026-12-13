import { besoinsDe, requeteBesoins } from '../gardes/lectures.ts';
import { and, eq, gt, gte, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { ajouterJours, exigerDateHeure } from '../dates.ts';
import type { Acteur } from '../droits.ts';
import { DonneeInvalide, RefusDroit } from '../erreurs.ts';
import type { AuChef, EtatDemande, GenreDemande } from '../listes.ts';
import type { Periode, Reglage } from '../planning/calendrier.ts';
import { avisRemplacement, demandeRemplacement, destinataireRemplacement, manoeuvre, personne } from '../schema.ts';
import { aCouvrir, parHeures, bandesDe, candidats, debutsCourts, decideurs, disponible, disponibles, EN_COURS, exigerCreneau, libresSur, lireContexte, manque, morceaux, periodesDe, peutRemplacer, requeteChefs, type Chef, type Contexte, type LigneDemande } from './contexte.ts';
import { finAuChef, peutRevenir, sansPreneur, texteAuChef } from './au-chef.ts';
import { partiesDe } from './partage.ts';
import { texteDemande } from './tranches.ts';

// Ce que montrent les écrans : Pour moi, Mes demandes, À valider, l'historique, le détail d'une demande.

export type Qui = { id: number; prenom: string; nom: string };
// `partir` : une demande de remplacement restée sans preneur peut devenir une demande au chef (décision 0058).
// `revenir` : « Je reviens finalement », sur un départ accordé (décision 0058).
export type Gestes = { accepter: boolean; prendrePartie: boolean; refuser: boolean; ouvrir: boolean; annuler: boolean; desister: boolean; valider: boolean; refuserApresCoup: boolean; partir: boolean; revenir: boolean };
// Une demande de gardes ou d'un créneau (décision 0055) : ses périodes demandées, les parties prises, le reste à pourvoir
// et, pour un destinataire, les heures du reste où il est libre.
export type Partage = { demandees: Periode[]; parties: { id: number; periodes: Periode[]; prenom: string; nom: string; etat: EtatDemande }[]; reste: Periode[]; libresPourMoi: Periode[] };
export type VueDemande = {
	id: number;
	genre: GenreDemande;
	// Une demande au chef, sans remplaçant (décision 0058), et son motif : vu du seul demandeur et des chefs qui tranchent.
	auChef: AuChef | null;
	raison: string | null;
	// Remplacement court : 2 ou 3 h, conclu dès l'acceptation.
	court: boolean;
	// Sur un créneau : début et fin libres, le circuit de la garde entière.
	creneau: boolean;
	etat: EtatDemande;
	demandeur: Qui;
	cible: Qui | null;
	// Envoyée à plusieurs collègues cochés (décision 0057) : eux. Vide sinon.
	choisis: Qui[];
	remplacant: Qui | null;
	periodes: Periode[];
	periodesCible: Periode[];
	manoeuvre: { id: number; theme: string; debut: string } | null;
	manoeuvreCible: { id: number; theme: string; debut: string } | null;
	texte: string;
	mot: string | null;
	motif: string | null;
	manque: string[];
	creeLe: string;
	debut: string;
	fin: string;
	ouverte: boolean;
	moi: 'demandeur' | 'remplacant' | 'destinataire' | 'valideur' | null;
	manquePourMoi: string[];
	gestes: Gestes;
	// Une partie prise : sa demande d'origine.
	origineId: number | null;
	partage: Partage | null;
};

const HISTORIQUE_MAX = 20;
const idsChoisis = (d: LigneDemande) => (d.choisis ? (JSON.parse(d.choisis) as number[]) : []);
const inconnu = (id: number): Qui => ({ id, prenom: '', nom: 'Agent parti' });

// La fin : la dernière période, ou le début d'une manœuvre.
// Entièrement partagée (plus de reste) : la fin de ses périodes demandées.
const finDe = (d: LigneDemande) => [...periodesDe(d.periodes), ...periodesDe(d.periodesCible), ...periodesDe(d.periodesDemandees)].reduce((f, p) => (p.fin > f ? p.fin : f), d.debut);

type Lu = { personnes: Qui[]; manoeuvres: { id: number; theme: string; debut: string }[]; destinataires: { demandeId: number; personneId: number; refuseLe: string | null }[] };

// `detail` : la page d'une demande, qui dit où l'agent est libre dans le reste. Une liste ne le calcule pas : il faudrait les semaines
// d'astreinte, que les listes ne calculent jamais (décision 0021) ; elle propose « Accepter » et « Une partie ».
function vue(d: LigneDemande, moi: number, lu: Lu, chefs: Chef[], ctx: Contexte | null, maintenant: string, detail = false): VueDemande {
	const qui = (id: number | null) => (id === null ? null : (lu.personnes.find((p) => p.id === id) ?? inconnu(id)));
	const m = (id: number | null) => lu.manoeuvres.find((x) => x.id === id) ?? null;
	// Un départ se tranche jusqu'à la fin de sa période.
	const avenir = (d.auChef === null ? d.debut : finAuChef(d)) > maintenant;
	const recue = lu.destinataires.some((x) => x.demandeId === d.id && x.personneId === moi && x.refuseLe === null);
	const estValideur = decideurs(chefs, d).includes(moi);
	// Un non-opérationnel (stagiaire, inapte temporaire) ne se voit rien proposer, même une demande reçue avant.
	const pourMoi = d.etat === 'attente' && avenir && recue && d.demandeurId !== moi && (d.cibleId === null || d.cibleId === moi) && (ctx === null || peutRemplacer(ctx, moi));
	const periodes = periodesDe(d.periodes);
	const periodesCible = periodesDe(d.periodesCible);
	const man = m(d.manoeuvreId);
	const manCible = m(d.manoeuvreCibleId);
	const texte =
		d.auChef !== null ? texteAuChef(d, man?.theme ?? null) : d.genre === 'manoeuvre' ? `manœuvre « ${man?.theme ?? ''} » contre « ${manCible?.theme ?? ''} »` : d.genre === 'echange' ? `${texteDemande(periodes)} contre ${texteDemande(periodesCible)}` : texteDemande(periodes.length > 0 || d.periodesDemandees === null ? periodes : periodesDe(d.periodesDemandees), parHeures(d));
	let manquePourMoi: string[] = [];
	if (pourMoi && ctx && d.genre !== 'manoeuvre') {
		manquePourMoi = manque(ctx, d.demandeurId, moi, d.debut.slice(0, 10));
		if (d.genre === 'echange' && periodesCible[0]) manquePourMoi = [...new Set([...manquePourMoi, ...manque(ctx, moi, d.demandeurId, periodesCible[0].debut.slice(0, 10))])];
	}
	const enCours = (EN_COURS as readonly string[]).includes(d.etat);
	// Entièrement partagée : plus rien à prendre, chaque partie se gère à part.
	const pleine = d.etat === 'conclue' && d.remplacantId === null && d.genre === 'remplacement';
	let partage: Partage | null = null;
	let toutPourMoi = true;
	let partageable = false;
	if (ctx && d.genre === 'remplacement' && d.auChef === null && d.court !== 1 && d.origineId === null) {
		const reste = d.etat === 'attente' ? periodes : [];
		const aPrendre = reste.filter((p) => p.debut > maintenant);
		const libresPourMoi = detail && pourMoi && aPrendre.length > 0 ? libresSur(ctx, moi, aPrendre, d.id) : [];
		// Libre sur une partie seulement : il ne prend pas « Tout ».
		toutPourMoi = libresPourMoi.length === 0 || disponible(ctx, moi, aCouvrir(ctx, d), d.id);
		partageable = pourMoi && aPrendre.length > 0 && (!detail || libresPourMoi.length > 0);
		partage = {
			demandees: d.periodesDemandees === null ? periodes : periodesDe(d.periodesDemandees),
			parties: partiesDe(ctx, d.id).map((x) => {
				const r = qui(x.remplacantId)!;
				return { id: x.id, periodes: periodesDe(x.periodes), prenom: r.prenom, nom: r.nom, etat: x.etat };
			}),
			reste,
			libresPourMoi
		};
	}
	return {
		id: d.id,
		genre: d.genre,
		auChef: d.auChef,
		raison: d.demandeurId === moi || estValideur ? d.raison : null,
		court: d.court === 1,
		creneau: d.creneau === 1,
		etat: d.etat,
		demandeur: qui(d.demandeurId)!,
		cible: qui(d.cibleId),
		// Les noms des cochés : au demandeur et aux chefs qui valident, pas aux cochés entre eux.
		choisis: d.demandeurId === moi || estValideur ? idsChoisis(d).map((id) => qui(id)!) : [],
		remplacant: qui(d.remplacantId),
		periodes,
		periodesCible,
		manoeuvre: man,
		manoeuvreCible: manCible,
		texte,
		mot: d.mot,
		motif: d.motif,
		manque: d.manque ? (JSON.parse(d.manque) as string[]) : [],
		creeLe: d.creeLe,
		debut: d.debut,
		fin: finDe(d),
		ouverte: d.genre === 'remplacement' && d.cibleId === null && d.choisis === null,
		moi: d.demandeurId === moi ? 'demandeur' : d.remplacantId === moi ? 'remplacant' : recue || d.cibleId === moi ? 'destinataire' : estValideur ? 'valideur' : null,
		manquePourMoi,
		origineId: d.origineId,
		partage,
		gestes: {
			accepter: pourMoi && toutPourMoi,
			prendrePartie: partageable,
			refuser: pourMoi,
			ouvrir: avenir && d.demandeurId === moi && d.genre === 'remplacement' && (d.cibleId !== null || d.choisis !== null) && ['attente', 'refusee'].includes(d.etat),
			annuler: d.auChef !== null ? avenir && d.demandeurId === moi && d.etat === 'a_valider' : avenir && enCours && !pleine && !((d.genre === 'manoeuvre' || d.court === 1) && d.etat === 'conclue') && ((d.demandeurId === moi && ['attente', 'refusee'].includes(d.etat)) || estValideur),
			desister: avenir && d.remplacantId === moi && d.genre !== 'manoeuvre' && ['a_valider', 'conclue'].includes(d.etat),
			valider: avenir && estValideur && d.etat === 'a_valider',
			// Court conclu : le demandeur, ou le chef si une aptitude manque, refuse le remplaçant avant le début.
			refuserApresCoup: avenir && d.court === 1 && d.etat === 'conclue' && (d.demandeurId === moi || (estValideur && d.manque !== null)),
			partir: d.demandeurId === moi && sansPreneur(d, maintenant),
			revenir: peutRevenir(d, moi, maintenant)
		}
	};
}

function moiDe(acteur: Acteur): number {
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	return acteur.id;
}

const lecturesCommunes = (base: Base, depuis: string) =>
	[
		base.select({ id: personne.id, prenom: personne.prenom, nom: personne.nom }).from(personne),
		base.select({ id: manoeuvre.id, theme: manoeuvre.theme, debut: manoeuvre.debut }).from(manoeuvre).where(gte(manoeuvre.debut, depuis))
	] as const;

// Les écrans Remplacements. Deux requêtes : le contexte (aptitudes, chefs), puis les demandes qui touchent l'agent.
export async function remplacementsDe(base: Base, acteur: Acteur, maintenant: string, reglage: Reglage) {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	const m = maintenant.slice(0, 16);
	const depuis = ajouterJours(aujourdhui, -60);
	const recues = base.select({ id: destinataireRemplacement.demandeId }).from(destinataireRemplacement).where(eq(destinataireRemplacement.personneId, moi));
	const [ctx, [demandes, destinataires, personnes, manoeuvres, besoins]] = await Promise.all([
		lireContexte(base, maintenant, reglage),
		base.batch([
			base
				.select()
				.from(demandeRemplacement)
				.where(
					and(
						gte(demandeRemplacement.debut, depuis),
						or(
							eq(demandeRemplacement.demandeurId, moi),
							eq(demandeRemplacement.remplacantId, moi),
							eq(demandeRemplacement.cibleId, moi),
							inArray(demandeRemplacement.id, recues),
							eq(demandeRemplacement.etat, 'a_valider')
						)
					)
				)
				.orderBy(demandeRemplacement.debut, demandeRemplacement.id),
			base.select().from(destinataireRemplacement).where(eq(destinataireRemplacement.personneId, moi)),
			...lecturesCommunes(base, depuis),
			// Les gardes non armées où agir (décision 0052) : l'état stocké.
			requeteBesoins(base, moi, maintenant)
		])
	]);
	const vues = demandes.map((d) => vue(d, moi, { personnes, manoeuvres, destinataires }, ctx.chefs, ctx, m));
	const active = (v: VueDemande) => (EN_COURS as readonly string[]).includes(v.etat) && v.fin > m;
	const impliques = vues.filter((v) => v.moi === 'demandeur' || v.moi === 'remplacant' || (v.moi === 'destinataire' && v.cible?.id === moi));
	return {
		pourMoi: vues.filter((v) => v.gestes.accepter || v.gestes.prendrePartie),
		miennes: impliques.filter(active),
		aValider: vues.filter((v) => v.gestes.valider),
		historique: impliques
			.filter((v) => !active(v))
			.sort((a, b) => b.debut.localeCompare(a.debut))
			.slice(0, HISTORIQUE_MAX),
		valideur: ctx.chefs.some((c) => c.personneId === moi),
		besoins: besoinsDe(besoins, moi)
	};
}

// Ce qu'un ancien destinataire voit d'une demande tranchée : son issue et sa période. Le remplaçant n'est pas nommé.
export type VueReduite = { id: number; issue: 'annulee' | 'prise' | 'expiree' | 'close'; demandeur: Qui | null; texte: string };

function reduite(d: LigneDemande, personnes: Qui[]): VueReduite {
	const parLeDemandeur = d.etat === 'annulee' && d.motif === null && d.trancheePar === `personne:${d.demandeurId}`;
	const issue = parLeDemandeur ? 'annulee' : d.etat === 'expiree' ? 'expiree' : d.etat === 'a_valider' || d.etat === 'conclue' ? 'prise' : 'close';
	return { id: d.id, issue, demandeur: parLeDemandeur ? (personnes.find((p) => p.id === d.demandeurId) ?? inconnu(d.demandeurId)) : null, texte: texteDemande(periodesDe(d.periodes), parHeures(d)) };
}

// Le détail d'une demande, pour qui y a part. Le demandeur d'une demande ouverte voit les disponibles, ceux qui ont ses aptitudes d'abord ;
// d'une demande à des collègues cochés, ceux qui ont refusé et combien d'autres sont libres (pour l'ouvrir à tous).
export async function demandeVue(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage) {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	if (!Number.isInteger(id) || id < 1) throw new DonneeInvalide('Demande introuvable');
	const [ctx, [lignes, destinataires, personnes, manoeuvres]] = await Promise.all([
		lireContexte(base, maintenant, reglage),
		base.batch([
			base.select().from(demandeRemplacement).where(eq(demandeRemplacement.id, id)),
			base.select().from(destinataireRemplacement).where(eq(destinataireRemplacement.demandeId, id)),
			...lecturesCommunes(base, ajouterJours(aujourdhui, -400)),
			// Ouvrir la demande marque lus ses avis, pour qui l'ouvre, dans le même envoi à la base.
			base.update(avisRemplacement).set({ lueLe: maintenant }).where(and(eq(avisRemplacement.personneId, moi), eq(avisRemplacement.demandeId, id), isNull(avisRemplacement.lueLe)))
		])
	]);
	const d = lignes[0];
	if (!d) throw new DonneeInvalide('Demande introuvable');
	// Un destinataire qui n'a pas pris la demande la voit tant qu'elle attend ; ensuite, il n'en voit que l'issue.
	const partie = d.demandeurId === moi || d.remplacantId === moi || d.cibleId === moi || decideurs(ctx.chefs, d).includes(moi);
	const destinataire = destinataires.find((x) => x.personneId === moi);
	if (!partie && destinataire && d.etat !== 'attente') return { reduite: reduite(d, personnes) };
	if (!partie && (destinataire?.refuseLe !== null || d.etat !== 'attente')) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Cette demande ne vous concerne pas.');
	const v = vue(d, moi, { personnes, manoeuvres, destinataires }, ctx.chefs, ctx, maintenant.slice(0, 16), true);
	const voitDisponibles = v.moi === 'demandeur' && d.genre === 'remplacement' && d.etat === 'attente' && d.debut > maintenant.slice(0, 16);
	const choisie = v.moi === 'demandeur' && v.gestes.ouvrir && d.choisis !== null;
	const deja = new Set(destinataires.map((x) => x.personneId));
	return {
		demande: v,
		disponibles: voitDisponibles && v.ouverte ? disponibles(ctx, d.demandeurId, aCouvrir(ctx, d), d.id) : [],
		refuses: choisie ? destinataires.filter((x) => x.refuseLe !== null).map((x) => x.personneId) : [],
		autresLibres: choisie ? disponibles(ctx, d.demandeurId, aCouvrir(ctx, d), d.id).filter((a) => !deja.has(a.id)).length : 0,
		recue: d.cibleId === null ? destinataires.filter((x) => x.refuseLe === null).length : null,
		valideurs: decideurs(ctx.chefs, d).map((x) => personnes.find((p) => p.id === x) ?? inconnu(x))
	};
}

// Un départ sans remplaçant pas encore fini : il se tranche jusqu'à la fin de sa période.
const departEnCours = (maintenant: string) => sql`(${demandeRemplacement.auChef} = 'partir' and json_extract(${demandeRemplacement.periodes}, '$[#-1].fin') > ${maintenant.slice(0, 16)})`;
export const TITRES_AU_CHEF: Record<AuChef, string> = { partir: 'Partir sans remplaçant', quitter: 'Quitter une manœuvre', rejoindre: 'Rejoindre une manœuvre' };

// À valider, ou à revoir : un court conclu à qui une aptitude manque (le chef peut refuser jusqu'au début).
const aRevoir = or(eq(demandeRemplacement.etat, 'a_valider'), and(eq(demandeRemplacement.court, 1), eq(demandeRemplacement.etat, 'conclue'), isNotNull(demandeRemplacement.manque)));

// La cloche du chef : les demandes à valider qu'il n'a pas tranchées. Une requête.
export async function nombreRemplacementsAValider(base: Base, acteur: Acteur, maintenant: string): Promise<number> {
	return (await remplacementsAValider(base, acteur, maintenant)).length;
}

// Les demandes à valider ou à revoir par l'acteur, pour l'accueil et la cloche. Une requête.
export async function remplacementsAValider(base: Base, acteur: Acteur, maintenant: string): Promise<{ id: number; equipeId: number | null; texte: string }[]> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (acteur.type !== 'personne') return [];
	const [demandes, chefs, personnes] = await base.batch([
		base.select().from(demandeRemplacement).where(and(aRevoir, or(gt(demandeRemplacement.debut, maintenant.slice(0, 16)), departEnCours(maintenant)))),
		requeteChefs(base, aujourdhui),
		base
			.select({ id: personne.id, prenom: personne.prenom, nom: personne.nom })
			.from(personne)
			.where(
				inArray(
					personne.id,
					base
						.select({ id: demandeRemplacement.demandeurId })
						.from(demandeRemplacement)
						.where(aRevoir)
						.union(base.select({ id: sql<number>`${demandeRemplacement.remplacantId}` }).from(demandeRemplacement).where(aRevoir))
				)
			)
	]);
	const nom = (id: number | null) => {
		const p = personnes.find((x) => x.id === id);
		return p ? `${p.prenom} ${p.nom}` : '';
	};
	return demandes
		.filter((d) => decideurs(chefs, d).includes(acteur.id))
		.map((d) => ({
			id: d.id,
			equipeId: d.equipeId,
			texte:
				d.auChef !== null
					? `${TITRES_AU_CHEF[d.auChef]}, ${nom(d.demandeurId)}${d.auChef === 'partir' ? `, ${texteAuChef(d)}` : ''}`
					: d.court === 1
					? `Remplacement court, ${nom(d.demandeurId)}, ${texteDemande(periodesDe(d.periodes))}, il manque ${(JSON.parse(d.manque ?? '[]') as string[]).join(', ')} à ${nom(d.remplacantId)}`
					: `Remplacement à valider, ${nom(d.demandeurId)}, ${texteDemande(periodesDe(d.periodes), d.creneau === 1)}`
		}));
}

// Les demandes reçues qui attendent une réponse de l'acteur (À ne pas manquer). Une requête.
export const requetePourMoi = (base: Base, moi: number, maintenant: string) =>
	base
		.select({ id: demandeRemplacement.id, genre: demandeRemplacement.genre, periodes: demandeRemplacement.periodes, periodesCible: demandeRemplacement.periodesCible, creneau: demandeRemplacement.creneau, periodesDemandees: demandeRemplacement.periodesDemandees, debut: demandeRemplacement.debut, prenom: personne.prenom, nom: personne.nom })
		.from(destinataireRemplacement)
		.innerJoin(demandeRemplacement, eq(demandeRemplacement.id, destinataireRemplacement.demandeId))
		.innerJoin(personne, eq(personne.id, demandeRemplacement.demandeurId))
		.where(
			and(
				eq(destinataireRemplacement.personneId, moi),
				// Seul un opérationnel a quelque chose à prendre : la règle de peutRemplacer (contexte.ts), en SQL.
				sql`exists (select 1 from personne as moi where moi.id = ${moi} and moi.statut = 'operationnel')`,
				isNull(destinataireRemplacement.refuseLe),
				eq(demandeRemplacement.etat, 'attente'),
				gt(demandeRemplacement.debut, maintenant.slice(0, 16)),
				or(isNull(demandeRemplacement.cibleId), eq(demandeRemplacement.cibleId, moi))
			)
		)
		.orderBy(demandeRemplacement.debut);

// Le parcours « Me faire remplacer » ou « Échanger » : mes semaines (toutes leurs tranches), les collègues libres sur les périodes
// choisies (gardées seulement si elles sont à moi et libres). Pour un échange : les collègues qui ont une période à me donner,
// ses semaines vues par moi, et les aptitudes contrôlées du collègue qui me manquent pour ses périodes (`periodesAvec`).
export async function pourDemander(base: Base, acteur: Acteur, maintenant: string, reglage: Reglage, choix: { periodes?: Periode[]; echange?: boolean; avec?: number | null; periodesAvec?: Periode[] } = {}) {
	exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	// Avec les durées du remplacement court : le lien « Quelques heures » n'est offert que si l'une tient.
	const ctx = await lireContexte(base, maintenant, reglage, true);
	const semaines = bandesDe(ctx, moi);
	const libres = semaines.flatMap((s) => s.tranches).filter((t) => t.etat === 'libre');
	const choisies = libres.filter((t) => (choix.periodes ?? []).some((p) => p.debut === t.debut && p.fin === t.fin)).map(({ debut, fin }) => ({ debut, fin }));
	const libresPour = candidats(ctx, moi, choisies);
	// Les semaines de chaque collègue, gardées : celles du collègue choisi ne sont pas recalculées.
	const leurs = new Map(choix.echange ? libresPour.map((c) => [c.id, bandesDe(ctx, c.id, moi)]) : []);
	const echangeables = libresPour.filter((c) => leurs.get(c.id)?.some((s) => s.tranches.some((t) => t.etat === 'libre')));
	const avec = echangeables.find((c) => c.id === choix.avec) ?? null;
	const semainesAvec = avec ? leurs.get(avec.id)! : [];
	const siennes = semainesAvec.flatMap((s) => s.tranches).filter((t) => t.etat === 'libre' && (choix.periodesAvec ?? []).some((p) => p.debut === t.debut && p.fin === t.fin));
	const manqueMoi = avec && siennes[0] ? manque(ctx, avec.id, moi, siennes[0].debut.slice(0, 10)) : [];
	return { semaines, choisies, candidats: libresPour, echangeables, avec, semainesAvec, manqueMoi, court: debutsCourts(ctx, moi).length > 0, durees: ctx.durees };
}

// Le remplacement court : les débuts possibles aujourd'hui, au quart d'heure, avec les durées du centre qui y tiennent.
// `plage` : un début et une durée choisis ; s'ils sont possibles, les collègues libres sur ces heures (l'étape « À qui ? »).
export async function pourDemanderCourt(base: Base, acteur: Acteur, maintenant: string, reglage: Reglage, plage: { debut: string; duree: number } | null = null) {
	exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	const ctx = await lireContexte(base, maintenant, reglage, true);
	const debuts = debutsCourts(ctx, moi);
	const possible = plage !== null && debuts.some((d) => d.debut === plage.debut && d.durees.includes(plage.duree));
	const heures = possible ? { debut: plage.debut, fin: new Date(Date.parse(`${plage.debut}:00Z`) + plage.duree * 3_600_000).toISOString().slice(0, 16) } : null;
	return { debuts, durees: ctx.durees, plage: heures, candidats: heures ? candidats(ctx, moi, [heures]) : [] };
}

// Le remplacement sur un créneau : le créneau proposé, vérifié (sinon le refus, en clair), et les collègues libres dessus.
export async function pourDemanderCreneau(base: Base, acteur: Acteur, maintenant: string, reglage: Reglage, creneau: Periode | null): Promise<{ creneau: Periode | null; erreur: string | null; candidats: ReturnType<typeof candidats> }> {
	exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	if (creneau === null) return { creneau: null, erreur: null, candidats: [] };
	const ctx = await lireContexte(base, maintenant, reglage);
	try {
		const p = exigerCreneau(ctx, moi, creneau);
		return { creneau: p, erreur: null, candidats: candidats(ctx, moi, morceaux(ctx, [p])) };
	} catch (e) {
		if (e instanceof DonneeInvalide) return { creneau: null, erreur: e.message, candidats: [] };
		throw e;
	}
}
