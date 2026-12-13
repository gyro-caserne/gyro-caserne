import { and, eq, gt, gte, lte, or, sql } from 'drizzle-orm';
import type { Base } from '../base.ts';
import type { Poste } from '../armement.ts';
import { aLeDroitAuCentreSql } from '../droits.ts';

// Les colonnes du morceau, nommées avec leur table : dans une sous-requête, un nom seul serait pris à la table de la sous-requête.
const g = (colonne: string) => sql.raw(`"garde_armement"."${colonne}"`);
import { gardeArmement, personne, renfortGarde } from '../schema.ts';

// Ce que les pages lisent de l'armement des gardes : l'état stocké, jamais recalculé (décision 0052). Une requête, à placer dans un batch existant.

// Les titulaires du renfort polyvalent ce jour-là (un rôle tenu pour le centre qui le donne) : les alertes des gardes sonnent chez eux.
export function requetePolyvalents(base: Base, aujourdhui: string) {
	return base
		.select({ personneId: personne.id })
		.from(personne)
		.where(sql`${aLeDroitAuCentreSql(sql`${personne.id}`, 'RENFORT_POLYVALENT', aujourdhui)}`);
}

// Les renforts confirmés qui commencent entre `du` et `au` (dates), avec le nom de l'agent ; `personneId` : seulement les siens.
export function requeteRenforts(base: Base, du: string, au: string, personneId: number | null = null) {
	return base
		.select({ personneId: renfortGarde.personneId, debut: renfortGarde.debut, fin: renfortGarde.fin, tranche: renfortGarde.tranche, trancheFin: renfortGarde.trancheFin, nom: sql<string>`${personne.prenom} || ' ' || ${personne.nom}`.as('nom') })
		.from(renfortGarde)
		.innerJoin(personne, eq(personne.id, renfortGarde.personneId))
		.where(and(eq(renfortGarde.etat, 'confirme'), gte(renfortGarde.debut, du), lte(renfortGarde.debut, `${au}T23:59`), personneId === null ? undefined : eq(renfortGarde.personneId, personneId)));
}

// Les morceaux non armés pas encore finis, avec ce que la personne peut y faire : venir (elle est candidate), répondre à une demande
// de remplacement en attente qui les couvre (reçue par elle), confirmer un renfort (elle est chef de cette garde), ou suivre le sien.
export function requeteBesoins(base: Base, moi: number, maintenant: string) {
	const m = maintenant.slice(0, 16);
	const aujourdhui = m.slice(0, 10);
	const couvre = sql`exists (select 1 from json_each(d.periodes) x where json_extract(x.value, '$.debut') < ${g('fin')} and json_extract(x.value, '$.fin') > ${g('debut')})`;
	return base
		.select({
			debut: gardeArmement.debut,
			fin: gardeArmement.fin,
			arme: gardeArmement.arme,
			tranche: gardeArmement.tranche,
			trancheFin: gardeArmement.trancheFin,
			manque: gardeArmement.manque,
			// Seulement avant le début : un renfort se confirme avant le début.
			peutVenir: sql<number>`${g('debut')} > ${m} and exists (select 1 from json_each(${g('candidats')}) where value = ${moi})`.as('peut_venir'),
			// Chef de garde de l'équipe, chef de centre ou adjoint, en fonction.
			chef: sql<number>`exists (select 1 from attribution a join responsabilite r on r.id = a.responsabilite_id where a.personne_id = ${moi} and a.perimetre_type = r.type_perimetre and r.archivee_le is null and a.debut <= ${aujourdhui} and (a.fin is null or a.fin >= ${aujourdhui}) and (r.systeme in ('chef_centre', 'chef_centre_adjoint') or (r.systeme = 'chef_equipe' and a.perimetre_id = ${g('equipe_id')})))`.as('chef'),
			// Une demande en attente qui couvre le morceau : reçue par moi (ou à moi), sinon n'importe laquelle (pour les chefs).
			demandePourMoi: sql<number | null>`(select d.id from demande_remplacement d where d.etat = 'attente' and d.debut < ${g('fin')} and ${couvre} and (d.cible_id = ${moi} or (d.cible_id is null and exists (select 1 from destinataire_remplacement x where x.demande_id = d.id and x.personne_id = ${moi} and x.refuse_le is null))) order by d.debut limit 1)`.as('demande_pour_moi'),
			demande: sql<number | null>`(select d.id from demande_remplacement d where d.etat = 'attente' and d.debut < ${g('fin')} and ${couvre} order by d.debut limit 1)`.as('demande'),
			renforts: sql<string>`(select json_group_array(json_object('id', r.id, 'personneId', r.personne_id, 'etat', r.etat, 'nom', p.prenom || ' ' || p.nom)) from renfort_garde r join personne p on p.id = r.personne_id where r.debut < ${g('fin')} and r.fin > ${g('debut')} and r.etat in ('propose', 'confirme'))`.as('renforts')
		})
		.from(gardeArmement)
		// Armé, le morceau reste en vue de qui y vient en renfort : il peut encore se retirer.
		// Rien avant la mise en service (le premier réveil, marqué au journal).
		.where(and(sql`exists (select 1 from journal j where j.action = 'armement_en_service')`, or(eq(gardeArmement.arme, 0), sql`exists (select 1 from renfort_garde r where r.debut < ${g('fin')} and r.fin > ${g('debut')} and r.personne_id = ${moi} and r.etat in ('propose', 'confirme'))`), gt(gardeArmement.fin, m)))
		.orderBy(gardeArmement.debut);
}

export type RenfortVu = { id: number; personneId: number; etat: 'propose' | 'confirme'; nom: string };
// Une carte de besoin : `geste` dit ce que la personne peut faire ; les chefs voient aussi les renforts à confirmer.
export type Besoin = {
	debut: string;
	fin: string;
	arme: boolean;
	tranche: { debut: string; fin: string };
	manque: Poste[];
	chef: boolean;
	peutVenir: boolean;
	demande: number | null;
	mien: RenfortVu | null;
	renforts: RenfortVu[];
};

// Seules les cartes où la personne a quelque chose à faire ou à suivre.
export function besoinsDe(lignes: Awaited<ReturnType<typeof requeteBesoins>>, moi: number): Besoin[] {
	return lignes
		.map((l) => {
			const renforts = JSON.parse(l.renforts) as RenfortVu[];
			const chef = l.chef === 1;
			return {
				debut: l.debut,
				fin: l.fin,
				arme: l.arme === 1,
				tranche: { debut: l.tranche, fin: l.trancheFin },
				manque: JSON.parse(l.manque) as Poste[],
				chef,
				peutVenir: l.peutVenir === 1,
				demande: l.demandePourMoi ?? (chef ? l.demande : null),
				mien: renforts.find((r) => r.personneId === moi) ?? null,
				renforts: chef ? renforts.filter((r) => r.personneId !== moi) : []
			};
		})
		.filter((b) => b.chef || b.peutVenir || b.demande !== null || b.mien !== null);
}
