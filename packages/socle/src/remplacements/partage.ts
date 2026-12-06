import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { instruction } from '../base.ts';
import { existeAParis } from '../dates.ts';
import type { Acteur } from '../droits.ts';
import { DonneeInvalide } from '../erreurs.ts';
import { gardesApresDemande } from '../gardes/ecritures.ts';
import { ligneJournalSi } from '../journal.ts';
import type { EtatDemande } from '../listes.ts';
import type { Periode, Reglage } from '../planning/calendrier.ts';
import { demandeRemplacement, destinataireRemplacement } from '../schema.ts';
import { avis } from './avis.ts';
import { disponible, disponibles, exigerRemplacants, libresEnPartie, libresSur, manque, morceaux, periodesDe, valide, valideurs, type Contexte, type LigneDemande } from './contexte.ts';
import { accepterLue, avisEnPartie, ecrireDestinataires, equipeDe, exigerDemander, exigerRecue, lireDemande, nomDe, URL_POUR_MOI } from './demandes.ts';
import { recoller, soustraire, texteDemande } from './tranches.ts';

// Le remplacement partagé (décision 0055) : chaque partie prise devient sa propre demande, conclue ou à valider, rattachée à la demande
// d'origine (`origine_id`), qui ne garde dans `periodes` que le reste, en morceaux. Une minute n'est prise que par une seule personne.

const ENCORE_PRISES: EtatDemande[] = ['a_valider', 'conclue'];

// Prendre une partie d'une demande ouverte : un début et une fin, à la minute, dans un seul morceau du reste, encore à venir.
export async function prendrePartie(base: Base, acteur: Acteur, id: number, partie: { debut: unknown; fin: unknown }, maintenant: string, reglage: Reglage): Promise<'conclue' | 'a_valider'> {
	const moi = await exigerDemander(base, acteur, maintenant);
	const { d, destinataires, ctx } = await lireDemande(base, id, maintenant, reglage);
	exigerRemplacants(ctx, moi);
	exigerRecue(d, destinataires, moi);
	if (d.genre !== 'remplacement' || d.court === 1) throw new DonneeInvalide('Cette demande ne se partage pas');
	const { debut, fin } = partie;
	if (!valide(debut) || !valide(fin)) throw new DonneeInvalide('Indiquez le début et la fin');
	if (fin <= debut) throw new DonneeInvalide('La fin doit venir après le début');
	if (!existeAParis(debut) || !existeAParis(fin)) throw new DonneeInvalide('Cette heure n’existe pas cette nuit-là (passage à l’heure d’été)');
	const reste = periodesDe(d.periodes);
	const morceau = reste.find((m) => m.debut <= debut && fin <= m.fin);
	if (!morceau) throw new DonneeInvalide('Choisissez des heures encore à pourvoir, dans une seule période');
	// Un morceau commencé n'est plus à prendre : il expire à son début.
	if (morceau.debut <= ctx.maintenant || debut <= ctx.maintenant) throw new DonneeInvalide('Période déjà commencée');
	if (!disponible(ctx, moi, morceaux(ctx, [{ debut, fin }]), id)) throw new DonneeInvalide('Vous n’êtes pas disponible sur ces heures');
	// Toute une demande jamais partagée : c'est le geste « Tout », tel quel.
	if (d.periodesDemandees === null && reste.length === 1 && morceau.debut === debut && morceau.fin === fin) return accepterLue(base, d, moi, ctx, maintenant);
	return prendre(base, ctx, d, destinataires, moi, [{ debut, fin }], maintenant);
}

// L'écriture d'une prise, en un seul batch. Le reste est réécrit seulement s'il n'a pas changé depuis la lecture ; la partie n'est créée
// que si ce reste-là est bien écrit et qu'aucune partie en cours ne chevauche ses heures. Le dernier élément relit la partie créée.
export async function prendre(base: Base, ctx: Contexte, d: LigneDemande, destinataires: { personneId: number; refuseLe: string | null }[], moi: number, prises: Periode[], maintenant: string): Promise<'conclue' | 'a_valider'> {
	const reste = soustraire(periodesDe(d.periodes), prises);
	const pleine = reste.length === 0;
	const premiere = prises[0]!;
	const manquantes = manque(ctx, d.demandeurId, moi, premiere.debut.slice(0, 10));
	const etat = manquantes.length > 0 ? 'a_valider' : 'conclue';
	const json = JSON.stringify(prises);
	const origineApres: LigneDemande = { ...d, periodes: JSON.stringify(reste), debut: pleine ? d.debut : reste[0]!.debut, etat: pleine ? 'conclue' : 'attente', cibleId: null, periodesDemandees: d.periodesDemandees ?? d.periodes };
	const prise: LigneDemande = { ...d, id: 0, cibleId: null, periodes: json, periodesDemandees: null, debut: premiere.debut, etat, remplacantId: moi, manque: manquantes.length > 0 ? JSON.stringify(manquantes) : null, creeLe: maintenant, accepteeLe: maintenant, trancheePar: `personne:${moi}`, trancheeLe: maintenant, motif: null, relanceLe: null, creneau: 1, origineId: d.id };
	const origineEcrite = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.periodes} = ${origineApres.periodes} and ${demandeRemplacement.etat} = ${origineApres.etat})`;
	const chevauchee = sql`exists (select 1 from demande_remplacement c, json_each(c.periodes) j, json_each(${json}) q where c.origine_id = ${d.id} and c.etat in ('a_valider', 'conclue') and json_extract(j.value, '$.debut') < json_extract(q.value, '$.fin') and json_extract(j.value, '$.fin') > json_extract(q.value, '$.debut'))`;
	const cree = and(eq(demandeRemplacement.origineId, d.id), eq(demandeRemplacement.remplacantId, moi), eq(demandeRemplacement.accepteeLe, maintenant), eq(demandeRemplacement.periodes, json));
	const enfant = sql`(select max(${demandeRemplacement.id}) from ${demandeRemplacement} where ${cree})`;
	const si = sql`${enfant} is not null`;
	const texte = texteDemande(prises, true);
	const parMoi = `${nomDe(ctx, moi)}, ${texte}`;
	// Ceux qui l'avaient reçue, et pour une demande ciblée tous les libres : prévenus de ce qui reste, avec ce qu'ils peuvent en prendre.
	const aVenir = reste.filter((m) => m.debut > ctx.maintenant);
	const deja = new Set(destinataires.map((x) => x.personneId));
	const nouveaux = d.cibleId === null || aVenir.length === 0 ? [] : [...disponibles(ctx, d.demandeurId, morceaux(ctx, aVenir), d.id).map((a) => a.id), ...libresEnPartie(ctx, d.demandeurId, aVenir, d.id).map((a) => a.id)].filter((x) => x !== moi && !deja.has(x));
	const prevenus = [...destinataires.filter((x) => x.refuseLe === null).map((x) => x.personneId), ...nouveaux].filter((x) => x !== moi && x !== d.demandeurId);
	const tous: number[] = [];
	const enPartie: { id: number; libres: Periode[] }[] = [];
	for (const x of aVenir.length === 0 ? [] : prevenus) {
		if (disponible(ctx, x, morceaux(ctx, aVenir), d.id)) tous.push(x);
		else {
			const libres = libresSur(ctx, x, aVenir, d.id);
			if (libres.length > 0) enPartie.push({ id: x, libres });
		}
	}
	const resteTexte = `${nomDe(ctx, d.demandeurId)}, reste à pourvoir ${texteDemande(aVenir, true)}`;
	const equipeId = equipeDe(ctx, d.demandeurId, premiere) ?? d.equipeId;
	const chefs = valideurs(ctx.chefs, equipeId, d.demandeurId, moi);
	const url = `/remplacements/${d.id}`;
	const resultats = await base.batch([
		base
			.update(demandeRemplacement)
			.set({ periodes: origineApres.periodes, debut: origineApres.debut, etat: origineApres.etat, cibleId: null, periodesDemandees: origineApres.periodesDemandees })
			.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, 'attente'), eq(demandeRemplacement.periodes, d.periodes))),
		instruction(
			base,
			sql`insert into demande_remplacement (genre, demandeur_id, cible_id, periodes, equipe_id, debut, mot, etat, remplacant_id, manque, cree_le, acceptee_le, tranchee_par, tranchee_le, creneau, origine_id) select 'remplacement', ${d.demandeurId}, null, ${json}, ${equipeId}, ${premiere.debut}, ${d.mot}, ${etat}, ${moi}, ${prise.manque}, ${maintenant}, ${maintenant}, ${`personne:${moi}`}, ${maintenant}, 1, ${d.id} where ${origineEcrite} and not ${chevauchee}`
		),
		ecrireDestinataires(base, d.id, nouveaux, si),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'prendre_partie', cibleType: 'demande_remplacement', cibleId: d.id, details: { etat, manque: manquantes, periodes: prises.length } }, maintenant, si),
		...avis(base, [d.demandeurId], enfant, 'acceptee', etat === 'a_valider' ? `${parMoi}, à valider par le chef de garde` : parMoi, url, maintenant, si),
		...avis(base, chefs, enfant, etat === 'a_valider' ? 'a_valider' : 'informe', etat === 'a_valider' ? `${parMoi}, il manque ${manquantes.join(', ')}` : `${nomDe(ctx, moi)} remplace ${nomDe(ctx, d.demandeurId)}, ${texte}`, url, maintenant, si),
		...avis(base, tous, d.id, 'recue', resteTexte, URL_POUR_MOI, maintenant, si),
		...avisEnPartie(base, enPartie, d.id, resteTexte, maintenant, si),
		// L'armement des gardes touchées, sur le contexte déjà lu.
		...(etat === 'conclue' ? gardesApresDemande(base, ctx, [origineApres, { ...prise, equipeId }], maintenant, si) : []),
		base.select({ id: demandeRemplacement.id }).from(demandeRemplacement).where(cree)
	]);
	if ((resultats.at(-1) as { id: number }[]).length === 0) throw new DonneeInvalide('Ces heures viennent d’être prises. Choisissez de nouveau');
	return etat;
}

// Une partie prise qui se libère (désistement, refus du chef) : elle passe « annulée » et ses heures encore à venir retournent à la demande
// d'origine, recollées au reste, qui repart en attente. Sauf si la demande d'origine a été annulée : le demandeur reste alors d'astreinte.
// `ecarter` : le remplaçant ne revoit plus la demande d'origine (refus du chef). Écritures à placer dans le batch du geste.
export function libererPartie(base: Base, ctx: Contexte, d: LigneDemande, origine: LigneDemande, destinataires: { personneId: number; refuseLe: string | null }[], qui: number, motif: string, maintenant: string, depuis: EtatDemande[], ecarter: boolean) {
	const rendues = periodesDe(d.periodes).filter((p) => p.debut > ctx.maintenant);
	const recollee = resteRendu(origine, rendues, ctx.maintenant);
	const repart = rendues.length > 0 && recollee !== null;
	const reste = recollee ?? [];
	const inchangee = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${origine.id} and ${demandeRemplacement.etat} = ${origine.etat} and ${demandeRemplacement.periodes} = ${origine.periodes})`;
	const liberee = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.etat} = 'annulee' and ${demandeRemplacement.trancheeLe} = ${maintenant} and ${demandeRemplacement.trancheePar} = ${`personne:${qui}`})`;
	const encore = repart ? destinataires.filter((x) => x.refuseLe === null && x.personneId !== d.remplacantId && x.personneId !== d.demandeurId && libresSur(ctx, x.personneId, rendues, d.id).length > 0).map((x) => x.personneId) : [];
	// Envoyée à des collègues cochés dont aucun ne reste, sans autre partie en cours : « refusée », comme après un refus (demandes.ts).
	const etat = origine.choisis !== null && !destinataires.some((x) => x.refuseLe === null && x.personneId !== d.remplacantId) && partiesDe(ctx, origine.id).every((x) => x.id === d.id) ? 'refusee' : 'attente';
	return [
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', motif, trancheePar: `personne:${qui}`, trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.id, d.id), inArray(demandeRemplacement.etat, depuis), repart ? inchangee : undefined)),
		...(repart
			? [
					base
						.update(demandeRemplacement)
						.set({ periodes: JSON.stringify(reste), debut: reste[0]!.debut, etat })
						.where(and(eq(demandeRemplacement.id, origine.id), eq(demandeRemplacement.etat, origine.etat), eq(demandeRemplacement.periodes, origine.periodes), liberee))
				]
			: []),
		...(ecarter
			? [
					base
						.update(destinataireRemplacement)
						.set({ refuseLe: maintenant })
						.where(and(eq(destinataireRemplacement.demandeId, origine.id), eq(destinataireRemplacement.personneId, d.remplacantId ?? 0), liberee))
				]
			: []),
		...avis(base, encore, origine.id, 'recue', `${nomDe(ctx, d.demandeurId)} est de nouveau sans remplaçant, ${texteDemande(rendues, true)}`, URL_POUR_MOI, maintenant, liberee, 'remplacements', false, rendues)
	] as const;
}

// Le reste d'une demande d'origine qui reprend des heures rendues, ou `null` si elle ne repart pas (annulée, refusée, prise en entier).
// Seuls les morceaux encore à venir se recollent : un morceau commencé n'est plus à prendre (en attente, il expire au prochain réveil ;
// une demande expirée n'en garde aucun). Sinon, des heures rendues recollées à un morceau commencé ne se prendraient plus.
export function resteRendu(origine: LigneDemande, rendues: Periode[], maintenant: string): Periode[] | null {
	if (!(origine.etat === 'attente' || origine.etat === 'expiree' || (origine.etat === 'conclue' && origine.remplacantId === null))) return null;
	const actuel = periodesDe(origine.periodes);
	const commences = origine.etat === 'attente' ? actuel.filter((p) => p.debut <= maintenant) : [];
	return [...commences, ...recoller(actuel.filter((p) => p.debut > maintenant), rendues, periodesDe(origine.periodesDemandees ?? origine.periodes))].sort((a, b) => a.debut.localeCompare(b.debut));
}

// Une demande entièrement partagée dont plus aucune partie n'est en cours (annulées par un chef, une fête ou un départ, expirées) :
// annulée, le demandeur redevient d'astreinte sur ces heures. À placer dans le batch, après les écritures qui annulent des parties.
export const fermerOrigines = (base: Base, maintenant: string) =>
	instruction(
		base,
		sql`update demande_remplacement set etat = 'annulee', motif = 'Plus aucune partie prise', tranchee_le = ${maintenant} where etat = 'conclue' and remplacant_id is null and periodes_demandees is not null and not exists (select 1 from demande_remplacement c where c.origine_id = demande_remplacement.id and c.etat in ('a_valider', 'conclue'))`
	);

// Les parties prises en cours d'une demande, déjà lues dans le contexte.
export const partiesDe = (ctx: Contexte, id: number) => ctx.demandes.filter((x) => x.origineId === id && ENCORE_PRISES.includes(x.etat)).sort((a, b) => a.debut.localeCompare(b.debut));
