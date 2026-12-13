import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { ajouterJours, exigerDateHeure } from '../dates.ts';
import { demandeRemplacement, personne } from '../schema.ts';
import { avis } from './avis.ts';
import { parHeures, periodesDe, requeteChefs, valideurs } from './contexte.ts';
import { fermerOrigines } from './partage.ts';
import { texteDemande } from './tranches.ts';

const RELANCE = '08:00';
// Un départ sans remplaçant (demande au chef) reste à trancher jusqu'à la fin de sa période : il n'expire qu'alors.
// Une demande au chef refusée est close : ni relancée, ni expirée.
const departFini = (m: string) => sql`(${demandeRemplacement.auChef} is not 'partir' or json_extract(${demandeRemplacement.periodes}, '$[#-1].fin') <= ${m})`;

// Toutes les dix minutes (voir planifie.ts) : une demande non conclue expire au début de sa première période ; une demande de remplacement
// (pas un court) en attente expire morceau par morceau, les suivants restent ouverts ;
// la veille de chacune de ses périodes, à partir de 8 h, une demande de remplacement sans remplaçant (sauf un court, du jour même) est relancée une fois, au demandeur et au chef de garde,
// et en urgence au chef de centre et à l'adjoint.
// Expirée à valider : le remplaçant et le chef sont prévenus aussi.
export async function remplacementsDuMoment(base: Base, maintenant: string): Promise<{ expirees: number; relances: number }> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const m = maintenant.slice(0, 16);
	const demain = ajouterJours(aujourdhui, 1);
	const sansRemplacant = inArray(demandeRemplacement.etat, ['attente', 'refusee']);
	// Une relance par jour au plus : la veille de chacune de ses périodes (une demande sur plusieurs nuits, chaque nuit).
	const pasRelanceeAujourdhui = sql`(${demandeRemplacement.relanceLe} is null or substr(${demandeRemplacement.relanceLe}, 1, 10) < ${aujourdhui})`;
	const [aExpirer, aRelancer] = await base.batch([
		base
			.select()
			.from(demandeRemplacement)
			.where(and(inArray(demandeRemplacement.etat, ['attente', 'refusee', 'a_valider']), lte(demandeRemplacement.debut, m), departFini(m), sql`(${demandeRemplacement.auChef} is null or ${demandeRemplacement.etat} = 'a_valider')`)),
		m.slice(11) >= RELANCE
			? base
					.select()
					.from(demandeRemplacement)
					.where(and(sansRemplacant, eq(demandeRemplacement.genre, 'remplacement'), isNull(demandeRemplacement.court), isNull(demandeRemplacement.auChef), pasRelanceeAujourdhui, sql`exists (select 1 from json_each(${demandeRemplacement.periodes}) j where substr(json_extract(j.value, '$.debut'), 1, 10) = ${demain})`))
			: base.select().from(demandeRemplacement).where(sql`0`)
	]);
	// Le plus souvent, rien à faire : les chefs et les noms ne sont lus que s'il le faut.
	if (aExpirer.length === 0 && aRelancer.length === 0) return { expirees: 0, relances: 0 };
	const [chefs, personnes] = await base.batch([requeteChefs(base, aujourdhui), base.select({ id: personne.id, prenom: personne.prenom, nom: personne.nom }).from(personne)]);
	const nom = (id: number) => {
		const p = personnes.find((x) => x.id === id);
		return p ? `${p.prenom} ${p.nom}` : '';
	};
	const ecritures = [];
	for (const d of aExpirer) {
		// Une demande de remplacement en attente expire morceau par morceau (décision 0055) : seuls ceux commencés sortent du reste.
		const periodes = periodesDe(d.periodes);
		const restants = periodes.filter((p) => p.debut > m);
		const passes = periodes.filter((p) => p.debut <= m);
		if (d.genre === 'remplacement' && d.court === null && d.etat !== 'a_valider' && restants.length > 0) {
			const reste = JSON.stringify(restants);
			const ecrit = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.periodes} = ${reste})`;
			ecritures.push(
				base
					.update(demandeRemplacement)
					.set({ periodes: reste, debut: restants[0]!.debut })
					.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, d.etat), eq(demandeRemplacement.periodes, d.periodes))),
				...avis(base, [d.demandeurId], d.id, 'expiree', `${texteDemande(passes, parHeures(d))}, le titulaire reste responsable`, `/remplacements/${d.id}`, maintenant, ecrit, 'remplacements', true, passes)
			);
			continue;
		}
		const si = sql`exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${d.id} and ${demandeRemplacement.etat} = 'expiree' and ${demandeRemplacement.trancheeLe} = ${maintenant})`;
		ecritures.push(
			base
				.update(demandeRemplacement)
				.set({ etat: 'expiree', trancheePar: 'planning', trancheeLe: maintenant })
				.where(and(eq(demandeRemplacement.id, d.id), eq(demandeRemplacement.etat, d.etat))),
			...(d.auChef !== null
				? avis(base, [d.demandeurId], d.id, 'expiree', `Sans réponse d’un chef, ${d.auChef === 'partir' ? texteDemande(periodesDe(d.periodes), parHeures(d)) : 'demande sur une manœuvre'}`, `/remplacements/${d.id}`, maintenant, si, 'remplacements', false, undefined, d.auChef)
				: avis(base, [d.demandeurId, ...(d.etat === 'a_valider' && d.remplacantId !== null ? [d.remplacantId, ...valideurs(chefs, d.equipeId, d.demandeurId, d.remplacantId)] : [])], d.id, 'expiree', `${texteDemande(periodesDe(d.periodes), parHeures(d)) || 'Échange de manœuvre'}, le titulaire reste responsable`, `/remplacements/${d.id}`, maintenant, si, 'remplacements', true))
		);
	}
	// Le chef de centre et l'adjoint l'apprennent aussi, en urgence (une seule fois, même s'ils valident pour l'équipe).
	const duCentre = [...new Set(chefs.filter((c) => c.systeme === 'chef_centre' || c.systeme === 'chef_centre_adjoint').map((c) => c.personneId))];
	for (const d of aRelancer) {
		// Les périodes de demain seulement.
		const demainLa = periodesDe(d.periodes).filter((p) => p.debut.slice(0, 10) === demain);
		const texte = texteDemande(demainLa, parHeures(d));
		const phrase = `${nom(d.demandeurId)} n’a pas encore de remplaçant demain, ${texte}`;
		const urgence = duCentre.filter((id) => id !== d.demandeurId);
		ecritures.push(
			base.update(demandeRemplacement).set({ relanceLe: maintenant }).where(and(eq(demandeRemplacement.id, d.id), pasRelanceeAujourdhui)),
			...avis(base, [d.demandeurId], d.id, 'relance', `Personne n’a encore accepté votre demande, ${texte}`, `/remplacements/${d.id}`, maintenant, undefined, 'remplacements', false, demainLa),
			...avis(base, valideurs(chefs, d.equipeId, d.demandeurId, d.remplacantId).filter((id) => !urgence.includes(id)), d.id, 'relance', phrase, `/remplacements/${d.id}`, maintenant, undefined, 'remplacements', false, demainLa),
			...avis(base, urgence, d.id, 'relance', phrase, `/remplacements/${d.id}`, maintenant, undefined, 'urgences', false, demainLa)
		);
	}
	// Une partie à valider expirée peut laisser une demande partagée sans partie en cours.
	if (aExpirer.some((d) => d.origineId !== null)) ecritures.push(fermerOrigines(base, maintenant));
	const [premiere, ...autres] = ecritures;
	if (premiere) await base.batch([premiere, ...autres]);
	return { expirees: aExpirer.length, relances: aRelancer.length };
}
