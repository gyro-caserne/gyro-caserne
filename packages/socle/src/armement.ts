import { asc, inArray, isNull, and } from 'drizzle-orm';
import type { Base } from './base.ts';
import { exigerDateHeure } from './dates.ts';
import { aLeDroit, type Acteur } from './droits.ts';
import { DonneeInvalide, RefusDroit } from './erreurs.ts';
import { ligneJournal } from './journal.ts';
import { nomActeur } from './actions/personnes.ts';
import { aptitude, reglageArmement, typeEngin } from './schema.ts';

// Les règles d'armement du centre : par engin, les postes de l'équipage ; et les aptitudes du centre reliées aux niveaux.
// Un agent plus qualifié tient un poste en dessous de son niveau. Une personne tient un seul poste.

export const POSTES = ['ca2', 'ca1', 'cod1', 'ce', 'agent'] as const;
export type Poste = (typeof POSTES)[number];
export const NIVEAUX = ['ca2', 'ca1', 'ce', 'equipier', 'cod2', 'cod1'] as const;
export type Niveau = (typeof NIVEAUX)[number];

export const LIBELLES_POSTE: Record<Poste, string> = { ca2: 'CA tout engins', ca1: 'CA 1 agrès', cod1: 'conducteur', ce: 'CE', agent: 'agent' };
export const LIBELLES_NIVEAU: Record<Niveau, string> = { ca2: 'Chef d’agrès tout engins', ca1: 'Chef d’agrès 1 agrès', ce: 'Chef d’équipe (CE)', equipier: 'Équipier', cod2: 'Conducteur COD2', cod1: 'Conducteur COD1' };

// Ce que couvre chaque niveau. Tout agent tient le poste « agent » : le niveau équipier ne change rien à l'armement.
const COUVRE: Record<Niveau, Poste[]> = { ca2: ['ca2', 'ca1', 'ce'], ca1: ['ca1', 'ce'], ce: ['ce'], equipier: ['agent'], cod2: ['cod1'], cod1: ['cod1'] };
// Pour un remplacement, les niveaux que tient chaque niveau, lui compris (décision 0051).
const TIENT: Record<Niveau, Niveau[]> = { ca2: ['ca2', 'ca1', 'ce', 'equipier'], ca1: ['ca1', 'ce', 'equipier'], ce: ['ce', 'equipier'], equipier: ['equipier'], cod2: ['cod2', 'cod1'], cod1: ['cod1'] };

export type Postes = Record<Poste, number>;
export type Engin = { nom: string; postes: Postes };
// `temoin` : l'engin témoin, absent tant qu'il n'est pas réglé (le FPT, ou le premier engin).
export type ReglageArmement = { engins: Engin[]; niveaux: Record<Niveau, number | null>; temoin?: string };

const ENGINS_PAR_DEFAUT: Engin[] = [
	// Le CE conduit : pas de poste de conducteur.
	{ nom: 'VSAV', postes: { ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 } },
	{ nom: 'VTU', postes: { ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 } },
	{ nom: 'FPT', postes: { ca2: 1, ca1: 0, ce: 2, cod1: 1, agent: 2 } }
];
// Un type ajouté par le centre (CCF…), tant que son armement n'est pas réglé.
const POSTES_NOUVEAU_TYPE: Postes = { ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 };
// L'engin témoin : s'il est armé, les autres le sont. Il sert à l'armement des gardes, au planning d'été et à l'année suivante.
// Réglé par le centre ; sinon le FPT s'il existe, sinon le premier engin. Un témoin qui n'est plus un engin du réglage est oublié.
export function enginTemoin(r: Pick<ReglageArmement, 'engins' | 'temoin'>): Engin {
	return r.engins.find((e) => e.nom === r.temoin) ?? r.engins.find((e) => e.nom === 'FPT') ?? r.engins[0]!;
}
const POSTES_MAX = 8;

// Les postes qu'un agent peut tenir, d'après ses aptitudes valables (identifiants).
export function postesDe(niveaux: ReglageArmement['niveaux'], aptitudes: Set<number>): Set<Poste> {
	const postes = new Set<Poste>(['agent']);
	for (const n of NIVEAUX) {
		const id = niveaux[n];
		if (id !== null && aptitudes.has(id)) for (const p of COUVRE[n]) postes.add(p);
	}
	return postes;
}

// Les aptitudes que couvrent celles d'un agent (identifiants) : les siennes, et celles des niveaux que tiennent les siennes.
export function aptitudesCouvertes(niveaux: ReglageArmement['niveaux'], aptitudes: Set<number>): Set<number> {
	const couvertes = new Set(aptitudes);
	for (const n of NIVEAUX) {
		const id = niveaux[n];
		if (id === null || !aptitudes.has(id)) continue;
		for (const m of TIENT[n]) if (niveaux[m] !== null) couvertes.add(niveaux[m]);
	}
	return couvertes;
}

// Les places de l'engin, des plus exigeantes aux moins exigeantes.
const places = (postes: Postes) => POSTES.flatMap((p) => Array.from({ length: postes[p] }, () => p));

// La meilleure répartition (chaînes de réaffectation) : pour chaque place, l'indice du présent qui la tient, ou null.
function repartir(postes: Postes, presents: { postes: Set<Poste> }[]) {
	const liste = places(postes);
	const tenue: (number | null)[] = liste.map(() => null);
	const placer = (i: number, vues: Set<number>): boolean => {
		// Une place libre d'abord : on ne déplace personne sans besoin.
		const libre = liste.findIndex((p, j) => tenue[j] === null && !vues.has(j) && presents[i]!.postes.has(p));
		if (libre >= 0) {
			tenue[libre] = i;
			return true;
		}
		for (let j = 0; j < liste.length; j++) {
			if (vues.has(j) || !presents[i]!.postes.has(liste[j]!)) continue;
			vues.add(j);
			if (tenue[j] === null || placer(tenue[j]!, vues)) {
				tenue[j] = i;
				return true;
			}
		}
		return false;
	};
	presents.forEach((_, i) => placer(i, new Set()));
	return { liste, tenue };
}

// Armé si chaque place a sa personne, chacune une seule place.
// `manque` : les places restées vides dans la meilleure répartition, des plus exigeantes aux moins exigeantes.
export function armement(postes: Postes, presents: { id: number; postes: Set<Poste> }[]): { arme: boolean; manque: Poste[] } {
	const { liste, tenue } = repartir(postes, presents);
	const manque = liste.filter((_, j) => tenue[j] === null);
	return { arme: manque.length === 0, manque };
}

// Le poste de chacun dans cette répartition ; un présent « en plus » n'en a pas.
export function postesTenus(postes: Postes, presents: { id: number; postes: Set<Poste> }[]): Map<number, Poste> {
	const { liste, tenue } = repartir(postes, presents);
	return new Map(tenue.flatMap((i, j) => (i === null ? [] : [[presents[i]!.id, liste[j]!] as const])));
}

// La lecture du réglage, à placer dans un batch.
export const requeteArmement = (base: Base) => base.select({ valeur: reglageArmement.valeur }).from(reglageArmement);

// Le réglage lu ; sans ligne, les règles par défaut, les niveaux reliés aux aptitudes du même nom (`aptitudes` : celles du centre).
// Un réglage enregistré avant le niveau équipier se lit sans lui.
export function reglageArmementDe(lignes: { valeur: string }[], aptitudes: { id: number; nom: string }[]): ReglageArmement {
	if (lignes[0]) {
		const r = JSON.parse(lignes[0].valeur) as ReglageArmement;
		return { engins: r.engins, niveaux: Object.fromEntries(NIVEAUX.map((n) => [n, r.niveaux[n] ?? null])) as ReglageArmement['niveaux'], ...(r.temoin === undefined ? {} : { temoin: r.temoin }) };
	}
	const parNom = (nom: string) => aptitudes.find((a) => a.nom.toUpperCase() === nom)?.id ?? null;
	return { engins: ENGINS_PAR_DEFAUT, niveaux: { ca2: parNom('CA2'), ca1: parNom('CA1'), ce: parNom('CE'), equipier: null, cod2: parNom('COD2'), cod1: parNom('COD1') } };
}

export async function lireArmement(base: Base): Promise<ReglageArmement> {
	const [lignes, aptitudes] = await base.batch([requeteArmement(base), base.select({ id: aptitude.id, nom: aptitude.nom }).from(aptitude).where(isNull(aptitude.retireeLe))]);
	return reglageArmementDe(lignes, aptitudes);
}

// Pour la page d'armement : chaque type du centre, ceux d'origine d'abord. Le planning garde lireArmement : le témoin y est, une fois réglé.
export async function armementDuCentre(base: Base): Promise<ReglageArmement> {
	const [r, types] = await Promise.all([lireArmement(base), base.select({ nom: typeEngin.nom }).from(typeEngin).orderBy(asc(typeEngin.ordre), asc(typeEngin.id))]);
	return { ...r, engins: [...r.engins, ...enginsAjoutes(types, r.engins)] };
}

const enginsAjoutes = (types: { nom: string }[], connus: Engin[]): Engin[] => types.filter((t) => !connus.some((e) => e.nom === t.nom)).map((t) => ({ nom: t.nom, postes: { ...POSTES_NOUVEAU_TYPE } }));

export async function enregistrerArmement(base: Base, acteur: Acteur, r: ReglageArmement, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (!(await aLeDroit(base, acteur, 'GERER_LISTES', { type: 'centre' }, aujourdhui))) throw new RefusDroit('GERER_LISTES', { type: 'centre' });
	const types = await base.select({ nom: typeEngin.nom }).from(typeEngin).orderBy(asc(typeEngin.ordre), asc(typeEngin.id));
	const engins = [...ENGINS_PAR_DEFAUT, ...enginsAjoutes(types, ENGINS_PAR_DEFAUT)].map((defaut) => {
		const e = r.engins.find((x) => x.nom === defaut.nom) ?? defaut;
		const postes = Object.fromEntries(POSTES.map((p) => [p, e.postes[p]])) as Postes;
		if (!POSTES.every((p) => Number.isInteger(postes[p]) && postes[p] >= 0) || places(postes).length > POSTES_MAX || places(postes).length === 0) throw new DonneeInvalide(`${defaut.nom}, de 1 à ${POSTES_MAX} postes`);
		return { nom: defaut.nom, postes };
	});
	const niveaux = Object.fromEntries(NIVEAUX.map((n) => [n, r.niveaux[n] ?? null])) as ReglageArmement['niveaux'];
	const ids = Object.values(niveaux).filter((x): x is number => x !== null);
	if (!ids.every((x) => Number.isInteger(x))) throw new DonneeInvalide('Aptitude inconnue');
	const connues = ids.length ? await base.select({ id: aptitude.id }).from(aptitude).where(and(inArray(aptitude.id, ids), isNull(aptitude.retireeLe))) : [];
	if (connues.length !== new Set(ids).size) throw new DonneeInvalide('Aptitude inconnue');
	if (r.temoin !== undefined && !engins.some((e) => e.nom === r.temoin)) throw new DonneeInvalide('Engin témoin inconnu');
	const temoin = r.temoin === undefined ? {} : { temoin: r.temoin };
	const valeur = JSON.stringify({ engins, niveaux, ...temoin });
	await base.batch([
		base.insert(reglageArmement).values({ id: 1, valeur }).onConflictDoUpdate({ target: reglageArmement.id, set: { valeur } }),
		ligneJournal(base, { acteur: nomActeur(acteur), action: 'regler_armement', cibleType: 'centre', cibleId: null, details: { engins, niveaux, ...temoin } }, maintenant)
	]);
}
