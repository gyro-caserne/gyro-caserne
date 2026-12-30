import { and, asc, desc, eq, gte, inArray, lte, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { ajouterJours, enCours, exigerDate, exigerDateHeure, finEvenement, momentEvenement } from '../dates.ts';
import { effectifs, requeteConclues } from '../remplacements/effectifs.ts';
import { requeteRenforts } from '../gardes/lectures.ts';
import { aLeDroit, type Acteur } from '../droits.ts';
import { DonneeInvalide, RefusDroit } from '../erreurs.ts';
import { STATUTS_AVEC_ACCES, type ReponseEvenement } from '../listes.ts';
import { equipesConvoquees, type Convocation } from '../murs.ts';
import { ligneJournal } from '../journal.ts';
import { texte } from '../commun.ts';
import { nomActeur } from '../actions/personnes.ts';
import { affectationEquipe, anneePlanning, demandeRemplacement, equipe, gardeFete, gardeFeteCentre, personne, manoeuvre, publication, reponseEvenement, semaineChangee, vacancesScolaires, voteSondage } from '../schema.ts';
import { MANOEUVRES_PAR_DEFAUT } from '@gyro-caserne/centre';
import { colonnesPublication, type SondagePetitDejeuner } from './manoeuvres.ts';
import { avis } from './avis.ts';
import { jourEnLettres, texteDemande } from '../remplacements/tranches.ts';
import { groupeDeLaSemaine, nomsDeGroupes, requeteEtes } from './groupes.ts';
import { heuresDe, lirePlage, requeteFetes, requetePlagesPubliees, textesFetes } from './plages.ts';
import { fetesDeLAnnee } from './fetes.ts';
import { appliquerFetes, calculerAnnee, equipeAuMoment, feries, fetes, horairesDu, reglagesDe, semainesDe, tourDesFetes, type Fete, type FeteCentre, type Horaires, type Periode, type Reglage, type Reglages, type SemaineCalculee } from './calendrier.ts';

export type Convoques = 'tous' | number[];
// Les horaires de garde d'une année, vus à sa préparation.
export type VueHoraires = { valeur: Horaires; propres: boolean; centre: Horaires; precedente: Horaires; suivante: string | null };
// `fin` : le même jour que le début ; sans elle, la manœuvre dure 3 h.
export type DonneesManoeuvre = { id?: number; debut: string; fin?: string | null; theme: string; lieu: string; convoques: Convoques; petitDejeuner: boolean };
// `convoques` : les équipes ; `convocation` : avec les agents ajoutés ou retirés par un échange.
// `fin` : 3 h après le début pour une manœuvre saisie sans fin.
export type ManoeuvreVue = { id: number; debut: string; fin: string; theme: string; lieu: string; convoques: Convoques; convocation: Convocation; petitDejeuner: boolean; annulee: boolean; publiee: boolean; publicationId: number | null };
export type Vacances = { id: number; nom: string; debut: string; fin: string };
export type EquipePlanning = { id: number; nom: string; couleur: string };

const ANNEE_MIN = 2020;
const ANNEE_MAX = 2100;

export function exigerAnnee(annee: number): number {
	if (!Number.isInteger(annee) || annee < ANNEE_MIN || annee > ANNEE_MAX) throw new DonneeInvalide('Année invalide');
	return annee;
}

const peutGerer = (base: Base, acteur: Acteur, aujourdhui: string) => aLeDroit(base, acteur, 'GERER_PLANNING', { type: 'centre' }, aujourdhui);

export async function exigerGestion(base: Base, acteur: Acteur, maintenant: string): Promise<string> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (!(await peutGerer(base, acteur, aujourdhui))) throw new RefusDroit('GERER_PLANNING', { type: 'centre' });
	return aujourdhui;
}

export const journalPlanning = (base: Base, acteur: Acteur, action: string, details: object, maintenant: string, cibleId: number | SQL | null = null) =>
	ligneJournal(base, { acteur: nomActeur(acteur), action, cibleType: 'planning', cibleId, details }, maintenant);

export const vueManoeuvre = (m: typeof manoeuvre.$inferSelect): ManoeuvreVue => ({
	id: m.id,
	debut: m.debut,
	fin: finEvenement(m.debut, m.fin),
	theme: m.theme,
	lieu: m.lieu,
	convoques: equipesConvoquees(JSON.parse(m.convoques) as Convocation),
	convocation: JSON.parse(m.convoques) as Convocation,
	petitDejeuner: m.petitDejeuner === 1,
	annulee: m.annuleeLe !== null,
	publiee: m.publicationId !== null,
	publicationId: m.publicationId
});

// Les lectures communes à la préparation et à la consultation : années, semaines changées, manœuvres, vacances, équipes, historique des fêtes.
export function lectures(base: Base, debut: string, fin: string) {
	return [
		base.select().from(anneePlanning),
		base.select().from(semaineChangee).where(and(gte(semaineChangee.debut, debut), lte(semaineChangee.debut, fin))),
		base.select().from(manoeuvre).where(and(gte(manoeuvre.debut, debut), lte(manoeuvre.debut, `${fin}T23:59`))).orderBy(asc(manoeuvre.debut)),
		base.select().from(vacancesScolaires).where(and(lte(vacancesScolaires.debut, fin), gte(vacancesScolaires.fin, debut))).orderBy(asc(vacancesScolaires.debut)),
		base.select({ id: equipe.id, nom: equipe.nom, couleur: equipe.couleur, active: equipe.active }).from(equipe).orderBy(asc(equipe.ordreRotation)),
		base.select().from(gardeFete).orderBy(desc(gardeFete.annee), asc(gardeFete.fete))
	] as const;
}

// `reglages` : celui de chaque année (ses horaires), l'année d'après comprise pour la dernière semaine.
export const semainesCalculees = (annee: number, ordreJson: string | undefined, changees: { debut: string; equipeId: number }[], reglages: Reglages, entre?: Periode): SemaineCalculee[] => {
	const ordre = JSON.parse(ordreJson ?? '[]') as number[];
	if (ordre.length === 0) return [];
	return calculerAnnee(annee, reglages(annee), ordre, new Map(changees.filter((c) => c.debut.startsWith(`${annee}-`)).map((c) => [c.debut, c.equipeId])), entre, reglages(annee + 1));
};

// L'ordre que donnerait la référence du centre (centre.ts) pour la première semaine de l'année, parmi les équipes actives.
export function ordrePropose(annee: number, reglage: Reglage, equipes: { id: number; active: number }[]): number[] {
	const actives = equipes.filter((e) => e.active === 1);
	const premiere = semainesDe(annee, reglage)[0]!.debut;
	const semaines = Math.round((Date.parse(premiere) - Date.parse(reglage.reference.date)) / (7 * 864e5));
	const n = actives.length;
	const decalage = (((reglage.reference.equipe - 1 + semaines) % n) + n) % n;
	return [...actives.slice(decalage), ...actives.slice(0, decalage)].map((e) => e.id);
}

// L'historique des fêtes : les saisies, complétées par les années publiées des trois dernières années.
export function historiqueDesFetes(annee: number, annees: (typeof anneePlanning.$inferSelect)[], changees: { debut: string; equipeId: number }[], saisies: { annee: number; fete: Fete; equipeId: number }[], reglages: Reglages) {
	const historique: { annee: number; fete: Fete; equipeId: number }[] = saisies.map((s) => ({ annee: s.annee, fete: s.fete, equipeId: s.equipeId }));
	for (const a of annees.filter((x) => x.annee < annee && x.annee >= annee - 3 && x.publieeLe !== null)) {
		const f = fetes(a.annee, semainesCalculees(a.annee, a.ordre, changees, reglages));
		for (const [fete, id] of [['noel', f.noel], ['nouvel_an', f.nouvelAn]] as const) {
			if (id !== null && !historique.some((h) => h.annee === a.annee && h.fete === fete)) historique.push({ annee: a.annee, fete, equipeId: id });
		}
	}
	return historique.sort((a, b) => b.annee - a.annee || a.fete.localeCompare(b.fete));
}

export type Preparation = Awaited<ReturnType<typeof preparerAnnee>>;

// Tout ce que le chef voit en préparant l'année. Les fêtes des années précédentes déjà dans l'appli complètent l'historique saisi.
export async function preparerAnnee(base: Base, acteur: Acteur, annee: number, maintenant: string, reglage: Reglage) {
	exigerAnnee(annee);
	await exigerGestion(base, acteur, maintenant);
	const [annees, changees, manoeuvres, vacances, equipes, saisies, lignesFetes, saisiesFetes] = await base.batch([...lectures(base, `${annee - 3}-01-01`, `${annee}-12-31`), requeteFetes(base, `${annee - 3}-01-01`, `${annee}-12-31`), base.select().from(gardeFeteCentre)]);
	const ligne = annees.find((a) => a.annee === annee);
	const reglages = reglagesDe(reglage, annees);
	const semaines = semainesCalculees(annee, ligne?.ordre, changees, reglages);
	const historique = historiqueDesFetes(annee, annees, changees, saisies, reglages);
	const actives = equipes.filter((e) => e.active === 1);
	return {
		annee,
		publiee: ligne?.publieeLe ?? null,
		// Les horaires de garde de l'année ; `propres` : réglés pour elle (sinon, ceux du centre). `precedente` : ceux de l'année d'avant (sa dernière
		// semaine court jusqu'à la première relève) ; `suivante` : le JSON de ceux de l'année d'après, pour le calcul de la dernière semaine.
		horaires: { valeur: horairesDu(reglages(annee)), propres: Boolean(ligne?.horaires), centre: horairesDu(reglage), precedente: horairesDu(reglages(annee - 1)), suivante: annees.find((a) => a.annee === annee + 1)?.horaires ?? null } as VueHoraires,
		ordre: JSON.parse(ligne?.ordre ?? '[]') as number[],
		ordrePropose: ordrePropose(annee, reglage, equipes),
		semaines,
		manoeuvres: manoeuvres.filter((m) => m.debut.startsWith(`${annee}-`)).map(vueManoeuvre),
		vacances: vacances.filter((v) => v.fin >= `${annee}-01-01`) as Vacances[],
		feries: feries(annee),
		fetes: { ...fetes(annee, semaines), attendues: tourDesFetes(historique, actives.map((e) => e.id), annee), historique },
		// Les fêtes du centre de l'année (équipe imposée) et leur historique.
		fetesCentre: fetesDeLAnnee(annee, lignesFetes, saisiesFetes, actives.map((e) => e.id)),
		equipes: equipes.map(({ id, nom, couleur }) => ({ id, nom, couleur }))
	};
}

async function exigerEquipes(base: Base, ids: number[]) {
	if (!ids.every((id) => Number.isInteger(id) && id > 0)) throw new DonneeInvalide('Équipe inconnue');
	const connues = await base.select({ id: equipe.id }).from(equipe).where(inArray(equipe.id, ids));
	if (connues.length !== new Set(ids).size) throw new DonneeInvalide('Équipe inconnue');
}

export async function reglerRoulement(base: Base, acteur: Acteur, annee: number, ordre: number[], maintenant: string): Promise<void> {
	exigerAnnee(annee);
	await exigerGestion(base, acteur, maintenant);
	if (!Array.isArray(ordre) || ordre.length < 2 || new Set(ordre).size !== ordre.length) throw new DonneeInvalide('Au moins deux équipes, chacune une fois');
	await exigerEquipes(base, ordre);
	const json = JSON.stringify(ordre);
	await base.batch([
		base.insert(anneePlanning).values({ annee, ordre: json }).onConflictDoUpdate({ target: anneePlanning.annee, set: { ordre: json } }),
		journalPlanning(base, acteur, 'regler_roulement', { annee, ordre }, maintenant)
	]);
}

// `choix` : l'équipe voulue pour des semaines de l'année (jour de relève). Seuls les écarts au roulement sont gardés.
// Année publiée : une semaine commencée ne change plus ; un changement prévient les deux équipes et les remplacements touchés.
export async function changerSemaines(base: Base, acteur: Acteur, annee: number, choix: Record<string, number>, maintenant: string, reglage: Reglage): Promise<void> {
	exigerAnnee(annee);
	await exigerGestion(base, acteur, maintenant);
	const [lignes, changees] = await base.batch([base.select().from(anneePlanning).where(inArray(anneePlanning.annee, [annee, annee + 1])), base.select().from(semaineChangee).where(and(gte(semaineChangee.debut, `${annee}-01-01`), lte(semaineChangee.debut, `${annee}-12-31`)))]);
	const ligne = lignes.find((l) => l.annee === annee);
	if (!ligne || ligne.ordre === '[]') throw new DonneeInvalide('Réglez d’abord le roulement');
	const ordre = JSON.parse(ligne.ordre) as number[];
	const toutes = semainesCalculees(annee, ligne.ordre, changees, reglagesDe(reglage, lignes));
	const debuts = new Map(Object.entries(choix));
	for (const debut of debuts.keys()) if (!toutes.some((s) => s.debut === debut)) throw new DonneeInvalide('Semaine inconnue');
	await exigerEquipes(base, [...new Set(debuts.values())]);
	const changements = [...debuts].map(([debut, apres]) => ({ semaine: toutes.find((s) => s.debut === debut)!, apres })).filter((c) => c.semaine.equipeId !== c.apres);
	if (ligne.publieeLe !== null) for (const c of changements) exigerAVenir(c.semaine, maintenant);
	const ecritures = [];
	for (const [debut, equipeId] of debuts) {
		const i = toutes.findIndex((s) => s.debut === debut);
		ecritures.push(
			equipeId === ordre[i % ordre.length]
				? base.delete(semaineChangee).where(eq(semaineChangee.debut, debut))
				: base.insert(semaineChangee).values({ debut, equipeId }).onConflictDoUpdate({ target: semaineChangee.debut, set: { equipeId } })
		);
	}
	const avisChanges = ligne.publieeLe !== null ? await avisSemainesChangees(base, changements.map((c) => ({ semaine: c.semaine, apres: c.apres })), maintenant) : [];
	await base.batch([journalPlanning(base, acteur, 'changer_semaines', { annee, semaines: debuts.size }, maintenant), ...ecritures, ...avisChanges]);
}

// Une semaine commencée (ou passée) ne change plus d'équipe.
export function exigerAVenir(s: SemaineCalculee, maintenant: string) {
	const debut = s.periodes[0]?.debut ?? s.debut;
	if (debut <= maintenant.slice(0, 16)) throw new DonneeInvalide(`Semaine du ${jourEnLettres(s.debut)} commencée. Son équipe ne change plus`);
}

const ETATS_EN_JEU = ['attente', 'a_valider', 'conclue'] as const;

// Les demandes de remplacement (ou d'échange) conclues ou en cours dont une période tombe dans la semaine.
async function demandesDeSemaines(base: Base, semaines: SemaineCalculee[]) {
	if (semaines.length === 0) return [];
	const bornes = (s: SemaineCalculee) => ({ debut: s.periodes[0]?.debut ?? `${s.debut}T00:00`, fin: s.periodes.at(-1)?.fin ?? `${ajouterJours(s.debut, 7)}T00:00` });
	// Une demande (un échange surtout) peut commencer bien avant la semaine : on lit large, le recoupement fait le tri.
	const du = ajouterJours(semaines.map((s) => s.debut).sort()[0]!, -366);
	const au = ajouterJours(semaines.map((s) => s.debut).sort().at(-1)!, 7);
	const nom = (colonne: SQLWrapper) => sql<string>`coalesce((select p.prenom || ' ' || p.nom from personne p where p.id = ${colonne}), '')`;
	const lignes = await base
		.select({ genre: demandeRemplacement.genre, etat: demandeRemplacement.etat, demandeurId: demandeRemplacement.demandeurId, remplacantId: demandeRemplacement.remplacantId, periodes: demandeRemplacement.periodes, periodesCible: demandeRemplacement.periodesCible, creneau: demandeRemplacement.creneau, periodesDemandees: demandeRemplacement.periodesDemandees, auChef: demandeRemplacement.auChef, demandeur: nom(demandeRemplacement.demandeurId).as('nom_demandeur'), remplacant: nom(demandeRemplacement.remplacantId).as('nom_remplacant') })
		.from(demandeRemplacement)
		.where(and(inArray(demandeRemplacement.etat, [...ETATS_EN_JEU]), inArray(demandeRemplacement.genre, ['remplacement', 'echange']), gte(demandeRemplacement.debut, du), lte(demandeRemplacement.debut, `${au}T23:59`)))
		.orderBy(asc(demandeRemplacement.debut));
	return semaines.flatMap((s) => {
		const b = bornes(s);
		return lignes.flatMap((d) => {
			const dedans = [...(JSON.parse(d.periodes) as Periode[]), ...(d.periodesCible ? (JSON.parse(d.periodesCible) as Periode[]) : [])].filter((p) => p.debut < b.fin && b.debut < p.fin);
			if (dedans.length === 0) return [];
			const quand = texteDemande(dedans, d.creneau === 1 || d.periodesDemandees !== null);
			// Un départ sans remplaçant se dit sans son motif.
			const qui = d.auChef === 'partir' ? (d.etat === 'conclue' ? `${d.demandeur} indisponible` : `${d.demandeur} part sans remplaçant (à trancher)`) : d.etat === 'conclue' ? (d.genre === 'echange' ? `${d.demandeur} échange avec ${d.remplacant}` : `${d.demandeur} remplacé par ${d.remplacant}`) : d.remplacantId !== null ? `${d.demandeur} remplacé par ${d.remplacant} (à valider)` : `${d.demandeur} cherche un remplaçant`;
			return [{ semaine: s.debut, quand, texte: `${quand[0]!.toUpperCase()}${quand.slice(1)} : ${qui}`, conclu: d.etat === 'conclue', personnes: d.remplacantId !== null ? [d.demandeurId, d.remplacantId] : [d.demandeurId] }];
		});
	});
}

// Pour le chef, avant de changer l'équipe d'une semaine : les remplacements qui seront touchés.
export async function remplacementsDeSemaine(base: Base, acteur: Acteur, annee: number, debut: string, maintenant: string, reglage: Reglage): Promise<{ texte: string; conclu: boolean; personnes: number[] }[]> {
	exigerAnnee(annee);
	await exigerGestion(base, acteur, maintenant);
	const [lignes, changees] = await base.batch([base.select().from(anneePlanning).where(inArray(anneePlanning.annee, [annee, annee + 1])), base.select().from(semaineChangee).where(and(gte(semaineChangee.debut, `${annee}-01-01`), lte(semaineChangee.debut, `${annee}-12-31`)))]);
	const s = semainesCalculees(annee, lignes.find((l) => l.annee === annee)?.ordre, changees, reglagesDe(reglage, lignes)).find((x) => x.debut === debut);
	if (!s) return [];
	return (await demandesDeSemaines(base, [s])).map(({ texte, conclu, personnes }) => ({ texte, conclu, personnes }));
}

// Les avis d'une année publiée dont des semaines changent d'équipe : les agents des deux équipes, puis les personnes des remplacements touchés.
export async function avisSemainesChangees(base: Base, changements: { semaine: SemaineCalculee; apres: number }[], maintenant: string) {
	if (changements.length === 0) return [];
	const [equipes, agents, affectations] = await base.batch([
		base.select({ id: equipe.id, nom: equipe.nom }).from(equipe),
		base.select({ id: personne.id }).from(personne).where(inArray(personne.statut, [...STATUTS_AVEC_ACCES])),
		base.select({ personneId: affectationEquipe.personneId, equipeId: affectationEquipe.equipeId, debut: affectationEquipe.debut, fin: affectationEquipe.fin }).from(affectationEquipe)
	]);
	const demandes = await demandesDeSemaines(base, changements.map((c) => c.semaine));
	const nomEquipe = (id: number) => equipes.find((e) => e.id === id)?.nom ?? 'une autre équipe';
	// Un seul avis par personne, quel que soit le nombre de semaines changées : pour chaque semaine qui la regarde,
	// ses remplacements touchés, puis le changement.
	const parPersonne = new Map<number, { phrase: string; quand: string[] }[]>();
	for (const { semaine: s, apres } of changements) {
		const phrase = `La semaine du ${jourEnLettres(s.debut)} passe de l’${nomEquipe(s.equipeId)} à l’${nomEquipe(apres)}.`;
		const touchees = demandes.filter((d) => d.semaine === s.debut);
		const deLEquipe = agents.filter((a) => [s.equipeId, apres].includes(equipeLe(affectations.filter((x) => x.personneId === a.id), s.debut) ?? 0)).map((a) => a.id);
		for (const id of new Set([...deLEquipe, ...touchees.flatMap((d) => d.personnes)])) {
			const quand = [...new Set(touchees.filter((d) => d.personnes.includes(id)).map((d) => d.quand))];
			parPersonne.set(id, [...(parPersonne.get(id) ?? []), { phrase, quand }]);
		}
	}
	return [...parPersonne].flatMap(([id, semaines]) => {
		const touches = semaines.reduce((n, x) => n + x.quand.length, 0);
		const touche = touches > 0;
		const texte = [
			...semaines.map(({ phrase, quand }) => (quand.length === 0 ? phrase : `${quand.length > 1 ? `Vos remplacements (${quand.join(', ')}) sont touchés` : `Votre remplacement (${quand[0]}) est touché`}. ${phrase}`)),
			...(touche ? [touches > 1 ? 'Voyez-les avec votre chef de garde.' : 'Voyez-le avec votre chef de garde.'] : [])
		].join(' ');
		return avis(base, [id], 'semaine', texte, touche ? '/remplacements' : '/planning', maintenant);
	});
}

export async function noterFete(base: Base, acteur: Acteur, annee: number, fete: Fete, equipeId: number | null, maintenant: string): Promise<void> {
	exigerAnnee(annee);
	await exigerGestion(base, acteur, maintenant);
	if (fete !== 'noel' && fete !== 'nouvel_an') throw new DonneeInvalide('Fête inconnue');
	if (equipeId !== null) await exigerEquipes(base, [equipeId]);
	const cle = and(eq(gardeFete.annee, annee), eq(gardeFete.fete, fete));
	await base.batch([
		equipeId === null
			? base.delete(gardeFete).where(cle)
			: base.insert(gardeFete).values({ annee, fete, equipeId }).onConflictDoUpdate({ target: [gardeFete.annee, gardeFete.fete], set: { equipeId } }),
		journalPlanning(base, acteur, 'noter_fete', { annee, fete, equipeId }, maintenant)
	]);
}

export async function ajouterVacances(base: Base, acteur: Acteur, v: { nom: string; debut: string; fin: string }, maintenant: string): Promise<number> {
	await exigerGestion(base, acteur, maintenant);
	const nom = texte(v.nom, 'Nom', 60);
	exigerDate(v.debut);
	exigerDate(v.fin);
	if (v.fin < v.debut) throw new DonneeInvalide('Fin avant le début');
	const [lignes] = await base.batch([
		base.insert(vacancesScolaires).values({ nom, debut: v.debut, fin: v.fin }).returning({ id: vacancesScolaires.id }),
		journalPlanning(base, acteur, 'ajouter_vacances', { nom, debut: v.debut, fin: v.fin }, maintenant)
	]);
	return lignes[0]!.id;
}

export async function retirerVacances(base: Base, acteur: Acteur, id: number, maintenant: string): Promise<void> {
	await exigerGestion(base, acteur, maintenant);
	await base.batch([base.delete(vacancesScolaires).where(eq(vacancesScolaires.id, id)), journalPlanning(base, acteur, 'retirer_vacances', {}, maintenant, id)]);
}

// Contrôle une manœuvre saisie ; rend les colonnes à écrire.
export async function exigerManoeuvre(base: Base, d: DonneesManoeuvre, maintenant: string) {
	exigerDateHeure(d.debut, 'Début');
	const debut = d.debut.slice(0, 16);
	if (debut < maintenant.slice(0, 16)) throw new DonneeInvalide('Manœuvre passée');
	let fin: string | null = null;
	if (d.fin !== undefined && d.fin !== null) {
		exigerDateHeure(d.fin, 'Fin');
		fin = d.fin.slice(0, 16);
		if (fin.slice(0, 10) !== debut.slice(0, 10) || fin <= debut) throw new DonneeInvalide('La fin doit suivre le début, le même jour');
	}
	const theme = texte(d.theme, 'Thème', 100);
	const lieu = texte(d.lieu, 'Lieu', 200);
	let convoques: Convoques = 'tous';
	if (d.convoques !== 'tous') {
		if (!Array.isArray(d.convoques) || d.convoques.length === 0) throw new DonneeInvalide('Choisissez au moins une équipe');
		convoques = [...new Set(d.convoques)];
		await exigerEquipes(base, convoques);
	}
	return { debut, fin, theme, lieu, convoques: JSON.stringify(convoques), petitDejeuner: d.petitDejeuner ? 1 : 0 };
}

// `choix` : ceux du sondage petit-déjeuner du centre, pour une manœuvre annoncée qui en prend un.
export async function enregistrerManoeuvre(base: Base, acteur: Acteur, d: DonneesManoeuvre, maintenant: string, pdj: SondagePetitDejeuner = MANOEUVRES_PAR_DEFAUT): Promise<number> {
	await exigerGestion(base, acteur, maintenant);
	const valeurs = await exigerManoeuvre(base, d, maintenant);
	if (d.id === undefined) {
		const [lignes] = await base.batch([
			base.insert(manoeuvre).values(valeurs).returning({ id: manoeuvre.id }),
			journalPlanning(base, acteur, 'ajouter_manoeuvre', { debut: valeurs.debut }, maintenant, sql`last_insert_rowid()`)
		]);
		return lignes[0]!.id;
	}
	const [existante] = await base.select(colonnesExistante).from(manoeuvre).leftJoin(publication, eq(publication.id, manoeuvre.publicationId)).where(eq(manoeuvre.id, d.id));
	if (!existante || existante.annuleeLe !== null) throw new DonneeInvalide('Manœuvre inconnue');
	await base.batch([journalPlanning(base, acteur, 'modifier_manoeuvre', { debut: valeurs.debut }, maintenant, d.id), ...ecrituresModification(base, d.id, existante, valeurs, maintenant, pdj)]);
	return d.id;
}

// Ce qu'il faut savoir d'une manœuvre enregistrée pour la modifier.
export const colonnesExistante = { annuleeLe: manoeuvre.annuleeLe, publicationId: manoeuvre.publicationId, debut: manoeuvre.debut, convoques: manoeuvre.convoques, ouverture: publication.sondageOuverture, cloture: publication.sondageCloture, reponses: publication.sondageReponses, plusieurs: publication.sondagePlusieurs, seul: publication.sondageSeul, nominatif: publication.sondageNominatif };
type Existante = { annuleeLe: string | null; publicationId: number | null; debut: string; convoques: string; ouverture: string | null; cloture: string | null; reponses: string | null; plusieurs: number | null; seul: number | null; nominatif: number | null };
type Valeurs = Awaited<ReturnType<typeof exigerManoeuvre>>;

// Les écritures d'une modification (à la main ou par le fichier). Un sondage déjà publié garde ses choix.
export function ecrituresModification(base: Base, id: number, existante: Existante, valeurs: Valeurs, maintenant: string, pdj: SondagePetitDejeuner) {
	// Déjà annoncée : sa publication suit (les convoqués sont prévenus par manoeuvreChangee). Même date : le sondage garde sa clôture ;
	// nouvelle date : la clôture est recalculée et la relance pourra repartir.
	const memeDate = existante.debut === valeurs.debut;
	// Les échanges entre agents restent, tant que la manœuvre ne convoque pas tout le centre.
	const avant = JSON.parse(existante.convoques) as Convocation;
	const v = { ...valeurs };
	if (!Array.isArray(avant) && avant !== 'tous' && v.convoques !== '"tous"') v.convoques = JSON.stringify({ ...avant, equipes: JSON.parse(v.convoques) });
	const cloture = memeDate ? existante.cloture : null;
	const publie = existante.reponses === null ? null : (JSON.parse(existante.reponses) as string[]);
	const garde: SondagePetitDejeuner = publie ? { petitDejeuner: publie, petitDejeunerPlusieurs: existante.plusieurs === 1, petitDejeunerSeul: existante.seul === null ? null : (publie[existante.seul] ?? null) } : pdj;
	const suivre = existante.publicationId === null ? [] : [base.update(publication).set({ ...colonnesPublication(v, maintenant, garde, existante.ouverture, cloture, publie ? existante.nominatif === 1 : true), modifieeLe: maintenant }).where(eq(publication.id, existante.publicationId))];
	// Petit-déjeuner retiré : ses votes partent avec le sondage (remis, il reprendrait peut-être d'autres choix).
	const votes = existante.publicationId !== null && existante.reponses !== null && v.petitDejeuner === 0 ? [base.delete(voteSondage).where(eq(voteSondage.publicationId, existante.publicationId))] : [];
	return [base.update(manoeuvre).set({ ...v, ...(memeDate ? {} : { relanceLe: null }) }).where(eq(manoeuvre.id, id)), ...suivre, ...votes];
}

// Retirer : déjà annoncée, elle est annulée et sa publication le dit ; sinon, elle est effacée.
export const ecrituresRetrait = (base: Base, id: number, publicationId: number | null, maintenant: string) =>
	publicationId !== null
		? [base.update(manoeuvre).set({ annuleeLe: maintenant }).where(eq(manoeuvre.id, id)), base.update(publication).set({ annuleeLe: maintenant, modifieeLe: maintenant }).where(eq(publication.id, publicationId))]
		: [base.delete(manoeuvre).where(eq(manoeuvre.id, id))];

export async function supprimerManoeuvre(base: Base, acteur: Acteur, id: number, maintenant: string): Promise<void> {
	await exigerGestion(base, acteur, maintenant);
	const [existante] = await base.select().from(manoeuvre).where(eq(manoeuvre.id, id));
	if (!existante || existante.annuleeLe !== null) throw new DonneeInvalide('Manœuvre inconnue');
	if (existante.debut <= maintenant.slice(0, 16)) throw new DonneeInvalide('Manœuvre passée');
	await base.batch([journalPlanning(base, acteur, existante.publicationId !== null ? 'annuler_manoeuvre' : 'supprimer_manoeuvre', {}, maintenant, id), ...ecrituresRetrait(base, id, existante.publicationId, maintenant)]);
}

export async function publierAnnee(base: Base, acteur: Acteur, annee: number, maintenant: string): Promise<void> {
	exigerAnnee(annee);
	await exigerGestion(base, acteur, maintenant);
	const [ligne] = await base.select().from(anneePlanning).where(eq(anneePlanning.annee, annee));
	if (!ligne || ligne.ordre === '[]') throw new DonneeInvalide('Réglez d’abord le roulement');
	if (ligne.publieeLe !== null) return;
	await base.batch([base.update(anneePlanning).set({ publieeLe: maintenant }).where(eq(anneePlanning.annee, annee)), journalPlanning(base, acteur, 'publier_annee', { annee }, maintenant)]);
}

// Semaines d'une année publiée, avec le roulement : lecture partagée par l'onglet Planning, l'agenda et la tâche de nuit.
export function anneesPubliees(annees: (typeof anneePlanning.$inferSelect)[], changees: { debut: string; equipeId: number }[], reglages: Reglages, fetesCentre: FeteCentre[] = []): Map<number, SemaineCalculee[]> {
	return new Map(annees.filter((a) => a.publieeLe !== null).map((a) => [a.annee, appliquerFetes(semainesCalculees(a.annee, a.ordre, changees, reglages), fetesCentre)]));
}

// L'équipe de la personne à une date, d'après ses affectations.
export const equipeLe = (affectations: { equipeId: number; debut: string; fin: string | null }[], date: string) => affectations.find((a) => enCours(a.debut, a.fin, date))?.equipeId ?? null;

// Convoqué : son équipe l'est, sauf s'il a cédé sa place ; ou il a pris celle d'un autre.
export function convoque(c: Convocation, equipeId: number | null, personneId: number): boolean {
	if (c === 'tous') return true;
	if (!Array.isArray(c) && c.retires.includes(personneId)) return false;
	if (!Array.isArray(c) && c.ajoutes.includes(personneId)) return true;
	return equipeId !== null && (Array.isArray(c) ? c : c.equipes).includes(equipeId);
}

export type PlanningAgent =
	| { publiee: false; annee: number; peutPreparer: boolean }
	| {
			publiee: true;
			annee: number;
			peutPreparer: boolean;
			equipes: EquipePlanning[];
			semaines: (SemaineCalculee & { mienne: boolean; groupe: string | null })[];
			manoeuvres: (ManoeuvreVue & { convoque: boolean })[];
			vacances: Vacances[];
			feries: { date: string; nom: string }[];
			fetes: { noel: number | null; nouvelAn: number | null };
			monEquipe: number | null;
			// Les remplacements conclus de l'année ; `moi` : je cède ma période, ou je prends celle d'un autre.
			remplacements: { debut: string; fin: string; titulaire: string; remplacant: string; moi: 'cede' | 'prend' | null; creneau?: true; absent?: true }[];
			// Les renforts « Je peux venir » confirmés (décision 0052) ; `moi` : le mien.
			renforts?: { debut: string; fin: string; nom: string; moi: boolean }[];
			prochaine: {
				astreinte: { debut: string; fin: string; equipeId: number; groupe: string | null; enCours: boolean; periodes: Periode[]; fetes: string[] } | null;
				// `reponse` : la mienne, si la manœuvre est déjà annoncée.
				// `enCours` : commencée, pas finie ; on ne peut plus y répondre ni échanger sa place.
				manoeuvre: (ManoeuvreVue & { reponse: ReponseEvenement | null; enCours: boolean }) | null;
				fete: { fete: Fete; date: string } | null;
			};
	  };

// L'année vue par un agent (VOIR_PLANNING). Ses semaines suivent son équipe à la date de chaque relève.
// « Prochaine » regarde l'année demandée et la suivante, publiées.
export async function planningDe(base: Base, acteur: Acteur, annee: number, maintenant: string, reglage: Reglage): Promise<PlanningAgent> {
	exigerAnnee(annee);
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (!(await aLeDroit(base, acteur, 'VOIR_PLANNING', { type: 'centre' }, aujourdhui))) throw new RefusDroit('VOIR_PLANNING', { type: 'centre' });
	const moi = acteur.type === 'personne' ? acteur.id : 0;
	// Dès la mi-décembre de l'année d'avant : une semaine commencée fin décembre peut être encore en cours.
	const debutLecture = `${Math.min(annee, Number(aujourdhui.slice(0, 4))) - 1}-12-18`;
	const finLecture = `${Math.max(annee, Number(aujourdhui.slice(0, 4))) + 1}-12-31`;
	const [[annees, changees, manoeuvres, vacances, equipes, , conclues, lignesPlages, etes, lignesFetes, renforts], affectations, gerer] = await Promise.all([
		base.batch([...lectures(base, debutLecture, finLecture), requeteConclues(base, ajouterJours(`${annee}-01-01`, -7), ajouterJours(`${annee}-12-31`, 8)), requetePlagesPubliees(base, debutLecture, finLecture), requeteEtes(base), requeteFetes(base, debutLecture, finLecture), requeteRenforts(base, ajouterJours(`${annee}-01-01`, -7), ajouterJours(`${annee}-12-31`, 8))]),
		base.select({ equipeId: affectationEquipe.equipeId, debut: affectationEquipe.debut, fin: affectationEquipe.fin }).from(affectationEquipe).where(eq(affectationEquipe.personneId, moi)),
		peutGerer(base, acteur, aujourdhui)
	]);
	// Les années lues seulement : hors de cette fenêtre, les semaines changées ne sont pas lues. Chaque année n'est calculée
	// qu'à la demande, une fois (décision 0021).
	const publiees = annees.filter((a) => a.publieeLe !== null && a.annee >= Number(debutLecture.slice(0, 4)) && a.annee <= Number(finLecture.slice(0, 4))).sort((a, b) => a.annee - b.annee);
	const calculees = new Map<number, SemaineCalculee[]>();
	const reglages = reglagesDe(reglage, annees);
	const semainesDeLAnnee = (a: (typeof publiees)[number]) => {
		let s = calculees.get(a.annee);
		if (!s) calculees.set(a.annee, (s = appliquerFetes(semainesCalculees(a.annee, a.ordre, changees, reglages), lignesFetes)));
		return s;
	};
	const ligneAnnee = publiees.find((a) => a.annee === annee);
	if (!ligneAnnee) return { publiee: false, annee, peutPreparer: gerer };
	const semainesAnnee = semainesDeLAnnee(ligneAnnee);

	// Mes heures de la semaine : celles de mon équipe, ou mes plages de l'été publié (renfort compris, vacances retirées).
	const plages = lignesPlages.map(lirePlage);
	const miennes = (s: SemaineCalculee) => heuresDe(s, equipeLe(affectations, s.debut), moi, plages);
	const groupes = nomsDeGroupes(equipes);
	const avecMesHeures = (s: SemaineCalculee) => {
		const h = miennes(s);
		const groupe = groupeDeLaSemaine(etes, groupes, s);
		return h.length ? { ...s, periodes: h, mienne: true, groupe } : { ...s, mienne: false, groupe };
	};
	// Ma prochaine semaine et ma prochaine fête ne peuvent venir que d'une équipe (encore la mienne depuis le début de la semaine
	// en cours, ou plus tard) ou d'un renfort d'été à venir ; elles ne tombent pas avant la semaine en cours.
	const depuis = ajouterJours(aujourdhui, -15);
	const peutAvoir = affectations.some((a) => a.fin === null || a.fin >= depuis) || plages.some((p) => p.fin > maintenant && p.ajoutes.includes(moi));
	const aVenir = peutAvoir ? publiees.filter((a) => a.annee >= Number(depuis.slice(0, 4))) : [];
	let prochaineSemaine: ReturnType<typeof avecMesHeures> | undefined;
	for (const a of aVenir) {
		prochaineSemaine = semainesDeLAnnee(a)
			.filter((s) => s.periodes.at(-1)!.fin > maintenant)
			.map(avecMesHeures)
			.find((s) => s.mienne && s.periodes.at(-1)!.fin > maintenant);
		if (prochaineSemaine) break;
	}
	const vues = manoeuvres.map(vueManoeuvre).filter((m) => !m.annulee);
	const convoqueA = (m: ManoeuvreVue) => convoque(m.convocation, equipeLe(affectations, m.debut.slice(0, 10)), moi);
	const prochaineManoeuvre = vues.find((m) => momentEvenement(m.debut, maintenant, m.fin) !== 'passe' && convoqueA(m) && publiees.some((a) => a.annee === Number(m.debut.slice(0, 4))));
	const [reponse] = prochaineManoeuvre?.publicationId
		? await base.select({ reponse: reponseEvenement.reponse }).from(reponseEvenement).where(and(eq(reponseEvenement.publicationId, prochaineManoeuvre.publicationId), eq(reponseEvenement.personneId, moi)))
		: [];
	let fete: { fete: Fete; date: string } | null = null;
	for (const ligne of aVenir.filter((x) => x.annee >= Number(aujourdhui.slice(0, 4)))) {
		const a = ligne.annee;
		const f = fetes(a, semainesDeLAnnee(ligne));
		const candidates = [
			{ fete: 'noel' as const, date: `${a}-12-25`, equipeId: f.noel },
			{ fete: 'nouvel_an' as const, date: `${a}-12-31`, equipeId: f.nouvelAn }
		];
		const trouvee = candidates.find((c) => c.date >= aujourdhui && c.equipeId !== null && equipeLe(affectations, c.date) === c.equipeId);
		if (trouvee) {
			fete = { fete: trouvee.fete, date: trouvee.date };
			break;
		}
	}
	return {
		publiee: true,
		annee,
		peutPreparer: gerer,
		equipes: equipes.map(({ id, nom, couleur }) => ({ id, nom, couleur })),
		semaines: semainesAnnee.map(avecMesHeures),
		manoeuvres: vues.filter((m) => m.debut.startsWith(`${annee}-`)).map((m) => ({ ...m, convoque: convoqueA(m) })),
		vacances: vacances.filter((v) => v.debut <= `${annee}-12-31` && v.fin >= `${annee}-01-01`) as Vacances[],
		feries: feries(annee),
		fetes: fetes(annee, semainesAnnee),
		monEquipe: equipeLe(affectations, aujourdhui),
		remplacements: effectifs(conclues)
			// Jusqu'à la fin de la dernière semaine, qui déborde sur janvier : une plage après minuit, la nuit du Nouvel An, en est.
			.filter((r) => r.fin > `${annee}-01-01` && r.debut < semainesAnnee.at(-1)!.periodes.at(-1)!.fin)
			.map(({ debut, fin, titulaire, remplacant, titulaireId, remplacantId, creneau, absent }) => ({ debut, fin, titulaire, remplacant, moi: titulaireId === moi ? ('cede' as const) : remplacantId === moi ? ('prend' as const) : null, ...(creneau ? { creneau } : {}), ...(absent ? { absent } : {}) })),
		// Seulement s'il y en a : le planning d'avant reste le même, à l'octet près (empreintes de non-régression).
		...(renforts.length > 0 ? { renforts: renforts.map((r) => ({ debut: r.debut, fin: r.fin, nom: r.nom, moi: r.personneId === moi })) } : {}),
		prochaine: {
			astreinte: prochaineSemaine
				? { debut: prochaineSemaine.periodes[0]!.debut, fin: prochaineSemaine.periodes.at(-1)!.fin, equipeId: equipeAuMoment(prochaineSemaine, prochaineSemaine.periodes[0]!.debut), groupe: equipeAuMoment(prochaineSemaine, prochaineSemaine.periodes[0]!.debut) === prochaineSemaine.equipeId ? prochaineSemaine.groupe : null, enCours: prochaineSemaine.periodes[0]!.debut <= maintenant.slice(0, 16), periodes: prochaineSemaine.periodes, fetes: textesFetes(prochaineSemaine, equipes) }
				: null,
			manoeuvre: prochaineManoeuvre ? { ...prochaineManoeuvre, reponse: reponse?.reponse ?? null, enCours: momentEvenement(prochaineManoeuvre.debut, maintenant, prochaineManoeuvre.fin) === 'enCours' } : null,
			fete
		}
	};
}

// La page d'une manœuvre (nouvelle si `id` est nul) : la manœuvre et les équipes actives.
export async function manoeuvreAPreparer(base: Base, acteur: Acteur, id: number | null, maintenant: string): Promise<{ manoeuvre: ManoeuvreVue | null; equipes: EquipePlanning[] }> {
	await exigerGestion(base, acteur, maintenant);
	const [lignes, equipes] = await base.batch([
		base.select().from(manoeuvre).where(eq(manoeuvre.id, id ?? 0)),
		base.select({ id: equipe.id, nom: equipe.nom, couleur: equipe.couleur }).from(equipe).where(eq(equipe.active, 1)).orderBy(asc(equipe.ordreRotation))
	]);
	if (id !== null && !lignes[0]) throw new DonneeInvalide('Manœuvre inconnue');
	return { manoeuvre: lignes[0] ? vueManoeuvre(lignes[0]) : null, equipes };
}
