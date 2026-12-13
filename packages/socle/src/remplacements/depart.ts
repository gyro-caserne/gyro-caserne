import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { demandeRemplacement, destinataireRemplacement } from '../schema.ts';
import { avis } from './avis.ts';
import { parHeures, periodesDe, type LigneDemande } from './contexte.ts';
import { fermerOrigines, resteRendu } from './partage.ts';
import { texteDemande } from './tranches.ts';

const EN_COURS = ['attente', 'refusee', 'a_valider', 'conclue'] as const;

// Au départ d'une personne (écritures à placer dans un batch) : ses demandes en cours sont annulées, son remplaçant prévenu ;
// celles où elle remplaçait repartent (une demande ouverte attend un autre collègue, une ciblée passe « refusée »), le titulaire prévenu.
export async function remplacementsAuDepart(base: Base, personneId: number, maintenant: string) {
	const aVenir = sql`${demandeRemplacement.debut} > ${maintenant}`;
	// Un échange de manœuvre conclu a déjà déplacé les convocations : il reste tel quel.
	const pasManoeuvreConclue = sql`not (${demandeRemplacement.genre} = 'manoeuvre' and ${demandeRemplacement.etat} = 'conclue')`;
	// Les demandes d'origine des parties qu'elle avait prises, et leurs destinataires : dans le même envoi à la base.
	const sesParties = sql`(select ${demandeRemplacement.origineId} from ${demandeRemplacement} where ${demandeRemplacement.remplacantId} = ${personneId} and ${demandeRemplacement.origineId} is not null and ${demandeRemplacement.etat} in ('a_valider', 'conclue') and ${aVenir})`;
	const [touchees, origines, destinataires] = await base.batch([
		base
			.select()
			.from(demandeRemplacement)
			.where(and(or(eq(demandeRemplacement.demandeurId, personneId), eq(demandeRemplacement.remplacantId, personneId)), inArray(demandeRemplacement.etat, [...EN_COURS]), aVenir, pasManoeuvreConclue)),
		base.select().from(demandeRemplacement).where(inArray(demandeRemplacement.id, sesParties)),
		base.select().from(destinataireRemplacement).where(inArray(destinataireRemplacement.demandeId, sesParties))
	]);
	// Ses parties redeviennent à pourvoir, comme pour un désistement (décision 0055) : une écriture par demande d'origine.
	const parties = touchees.filter((d) => d.remplacantId === personneId && d.origineId !== null && d.demandeurId !== personneId);
	const rendues = origines.flatMap((o) => rendre(base, o, parties.filter((d) => d.origineId === o.id), destinataires.filter((x) => x.demandeId === o.id && x.personneId !== personneId), maintenant));
	const texte = (d: (typeof touchees)[number]) => texteDemande(periodesDe(d.periodes), parHeures(d)) || 'Échange de manœuvre';
	const prevenir = touchees.flatMap((d) =>
		d.demandeurId === personneId
			? avis(base, [...(d.remplacantId !== null && ['a_valider', 'conclue'].includes(d.etat) ? [d.remplacantId] : []), ...(d.cibleId !== null && d.etat === 'attente' ? [d.cibleId] : [])], d.id, 'annulee', `Départ du demandeur, ${texte(d)}`, `/remplacements/${d.id}`, maintenant)
			: d.genre === 'manoeuvre'
				? []
				: avis(base, [d.demandeurId], d.id, 'desistement', `Départ de votre remplaçant, ${texte(d)}. Vous redevenez responsable.`, `/remplacements/${d.id}`, maintenant)
	);
	return [
		...rendues,
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', motif: 'Départ du demandeur', trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.demandeurId, personneId), inArray(demandeRemplacement.etat, [...EN_COURS]), aVenir, pasManoeuvreConclue)),
		// Une demande au chef pas encore tranchée, même commencée (un départ se tranche jusqu'à sa fin).
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', motif: 'Départ du demandeur', trancheeLe: maintenant })
			.where(and(eq(demandeRemplacement.demandeurId, personneId), eq(demandeRemplacement.etat, 'a_valider'), sql`${demandeRemplacement.auChef} is not null`)),
		base
			.update(demandeRemplacement)
			.set({
				// Une partie que la demande d'origine n'a pas pu reprendre (elle a changé entre-temps, ou elle est annulée) : annulée, son remplaçant gardé.
				// Envoyée à des collègues cochés dont aucun autre ne reste : « refusée », comme après un refus (demandes.ts).
				etat: sql`case when ${demandeRemplacement.origineId} is not null then 'annulee'
					when ${demandeRemplacement.choisis} is not null and not exists (select 1 from destinataire_remplacement x where x.demande_id = ${demandeRemplacement.id} and x.refuse_le is null and x.personne_id <> ${personneId}) then 'refusee'
					when ${demandeRemplacement.genre} = 'remplacement' and ${demandeRemplacement.cibleId} is null then 'attente' else 'refusee' end`,
				remplacantId: sql`case when ${demandeRemplacement.origineId} is not null then ${demandeRemplacement.remplacantId} end`,
				manque: null,
				accepteeLe: null,
				motif: 'Départ du remplaçant',
				trancheeLe: maintenant
			})
			.where(and(eq(demandeRemplacement.remplacantId, personneId), inArray(demandeRemplacement.genre, ['remplacement', 'echange']), inArray(demandeRemplacement.etat, ['a_valider', 'conclue']), aVenir)),
		base.delete(destinataireRemplacement).where(and(eq(destinataireRemplacement.personneId, personneId), isNull(destinataireRemplacement.refuseLe))),
		...prevenir,
		// Les parties annulées peuvent laisser une demande partagée sans plus aucune partie.
		fermerOrigines(base, maintenant)
	] as const;
}

// Les parties d'un agent qui part, rendues à leur demande d'origine : annulées, leurs heures à venir recollées au reste, la demande
// repart en attente ; ceux qui l'avaient reçue sont prévenus. Seulement si la demande d'origine n'a pas changé et n'est pas annulée.
function rendre(base: Base, origine: LigneDemande, parties: LigneDemande[], destinataires: { personneId: number; refuseLe: string | null }[], maintenant: string) {
	const m = maintenant.slice(0, 16);
	const heures = parties.flatMap((d) => periodesDe(d.periodes)).filter((p) => p.debut > m);
	const reste = resteRendu(origine, heures, m);
	if (heures.length === 0 || reste === null) return [];
	const inchangee = and(eq(demandeRemplacement.id, origine.id), eq(demandeRemplacement.etat, origine.etat), eq(demandeRemplacement.periodes, origine.periodes));
	const encore = destinataires.filter((x) => x.refuseLe === null && x.personneId !== origine.demandeurId).map((x) => x.personneId);
	const repartie = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${origine.id} and ${demandeRemplacement.etat} = 'attente' and ${demandeRemplacement.periodes} = ${JSON.stringify(reste)})`;
	return [
		base
			.update(demandeRemplacement)
			.set({ etat: 'annulee', motif: 'Départ du remplaçant', trancheeLe: maintenant })
			.where(and(inArray(demandeRemplacement.id, parties.map((d) => d.id)), inArray(demandeRemplacement.etat, ['a_valider', 'conclue']), sql`exists (select 1 from ${demandeRemplacement} o where o.id = ${origine.id} and o.etat = ${origine.etat} and o.periodes = ${origine.periodes})`)),
		base.update(demandeRemplacement).set({ periodes: JSON.stringify(reste), debut: reste[0]!.debut, etat: 'attente' }).where(inchangee),
		...avis(base, encore, origine.id, 'recue', `De nouveau à pourvoir après un départ, ${texteDemande(heures, true)}`, '/remplacements?onglet=pour-moi', maintenant, repartie, 'remplacements', false, heures)
	];
}
