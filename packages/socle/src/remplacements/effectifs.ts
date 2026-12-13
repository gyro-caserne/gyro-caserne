import { and, eq, gte, inArray, lte, or, sql, type SQLWrapper } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { ajouterJours } from '../dates.ts';
import type { Periode } from '../planning/calendrier.ts';
import { demandeRemplacement } from '../schema.ts';

// Les remplacements conclus, période par période : qui tient l'astreinte à la place de qui. Pour le planning et l'agenda.

// `creneau` : seulement pour un remplacement sur un créneau, dit par ses heures.
// `absent` : parti sans remplaçant, accordé par un chef (décision 0058) ; personne ne tient ses heures, et le motif n'est jamais dit.
export type Effectif = Periode & { titulaireId: number; remplacantId: number | null; titulaire: string; remplacant: string; creneau?: true; absent?: true };
const marque = (creneau: number | null) => (creneau === 1 ? { creneau: true as const } : {});

const periodes = (json: string | null): Periode[] => (json ? (JSON.parse(json) as Periode[]) : []);

// Les demandes conclues qui commencent entre `du` et `au` (dates) ; `personneId` : seulement celles où elle a part.
export function requeteConclues(base: Base, du: string, au: string, personneId: number | null = null) {
	const nom = (colonne: SQLWrapper) => sql<string>`coalesce((select p.prenom || ' ' || p.nom from personne p where p.id = ${colonne}), '')`;
	return base
		.select({ id: demandeRemplacement.id, genre: demandeRemplacement.genre, demandeurId: demandeRemplacement.demandeurId, remplacantId: demandeRemplacement.remplacantId, periodes: demandeRemplacement.periodes, periodesCible: demandeRemplacement.periodesCible, creneau: demandeRemplacement.creneau, auChef: demandeRemplacement.auChef, demandeur: nom(demandeRemplacement.demandeurId).as('nom_demandeur'), nomRemplacant: nom(demandeRemplacement.remplacantId).as('nom_remplacant') })
		.from(demandeRemplacement)
		.where(
			and(
				eq(demandeRemplacement.etat, 'conclue'),
				inArray(demandeRemplacement.genre, ['remplacement', 'echange']),
				gte(demandeRemplacement.debut, du),
				lte(demandeRemplacement.debut, `${au}T23:59`),
				personneId === null ? undefined : or(eq(demandeRemplacement.demandeurId, personneId), eq(demandeRemplacement.remplacantId, personneId))
			)
		);
}

// Mes plages courtes cédées (2 ou 3 h, conclues) qui commencent aujourd'hui, ou hier soir et courent encore. Pour la plaque de l'Accueil.
// Avec mes créneaux cédés et mes départs accordés sans remplaçant, qui peuvent avoir commencé jusqu'à une semaine avant.
export function requeteCourtsCedes(base: Base, personneId: number, jour: string, veille: string) {
	return base
		.select({ periodes: demandeRemplacement.periodes, creneau: demandeRemplacement.creneau, auChef: demandeRemplacement.auChef, remplacant: sql<string>`coalesce((select p.prenom || ' ' || p.nom from personne p where p.id = ${demandeRemplacement.remplacantId}), '')` })
		.from(demandeRemplacement)
		.where(
			and(
				eq(demandeRemplacement.demandeurId, personneId),
				eq(demandeRemplacement.etat, 'conclue'),
				or(and(eq(demandeRemplacement.court, 1), gte(demandeRemplacement.debut, `${veille}T21:00`)), and(eq(demandeRemplacement.creneau, 1), gte(demandeRemplacement.debut, ajouterJours(jour, -8))), and(eq(demandeRemplacement.auChef, 'partir'), sql`json_extract(${demandeRemplacement.periodes}, '$[#-1].fin') >= ${jour}`)),
				lte(demandeRemplacement.debut, `${jour}T23:59`)
			)
		);
}

// Les plages pas encore finies, avec qui les tient.
export const courtsCedes = (lignes: { periodes: string; creneau: number | null; auChef: string | null; remplacant: string }[], maintenant: string) =>
	lignes.flatMap((l) => periodes(l.periodes).filter((p) => p.fin > maintenant).map((p) => ({ ...p, remplacant: l.remplacant, ...marque(l.creneau), ...(l.auChef === 'partir' ? { absent: true as const } : {}) })));

type Conclue = Awaited<ReturnType<typeof requeteConclues>>[number];

// Remplacement : le remplaçant tient les périodes du demandeur. Échange : en plus, le demandeur tient celles du collègue.
export function effectifs(lignes: Conclue[]): Effectif[] {
	return lignes
		.flatMap((d) => [
			...periodes(d.periodes).map((p) => ({ ...p, titulaireId: d.demandeurId, remplacantId: d.remplacantId, titulaire: d.demandeur, remplacant: d.nomRemplacant, ...marque(d.creneau), ...(d.auChef === 'partir' ? { absent: true as const } : {}) })),
			...periodes(d.periodesCible).map((p) => ({ ...p, titulaireId: d.remplacantId!, remplacantId: d.demandeurId, titulaire: d.nomRemplacant, remplacant: d.demandeur }))
		])
		.sort((a, b) => a.debut.localeCompare(b.debut));
}
