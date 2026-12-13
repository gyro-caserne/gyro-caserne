import { sql, type SQL } from 'drizzle-orm';
import { STATUTS_AVEC_ACCES } from '../listes.ts';

// Le nombre de demandes à valider (ou de courts à revoir, voir lectures.ts) par une personne, en SQL : même règle que valideurs() (contexte.ts), pour la cloche,
// sans requête de plus. Les chefs de l'équipe, ni demandeur ni remplaçant ; à défaut, le chef de centre et son adjoint.
const STATUTS = sql.raw(STATUTS_AVEC_ACCES.map((s) => `'${s}'`).join(', '));
const tient = (qui: SQL, systemes: string, equipe: SQL | null, aujourdhui: string) => sql`exists (select 1 from attribution a
	join responsabilite r on r.id = a.responsabilite_id
	join personne p on p.id = a.personne_id
	where ${qui} and r.systeme in (${sql.raw(systemes)}) and r.archivee_le is null and a.perimetre_type = r.type_perimetre
		and p.statut in (${STATUTS}) and a.debut <= ${aujourdhui} and (a.fin is null or a.fin >= ${aujourdhui})
		${equipe === null ? sql`` : sql`and a.perimetre_id = ${equipe}`})`;

// Qui valide des remplacements : chef d'une équipe, chef de centre ou adjoint (comme requeteChefs, contexte.ts).
export const valideurSql = (moi: number | SQL, aujourdhui: string) => tient(sql`a.personne_id = ${moi}`, "'chef_equipe', 'chef_centre', 'chef_centre_adjoint'", null, aujourdhui);

// `moi` : un identifiant, ou la colonne d'une requête (la pastille de chaque personne d'un lot d'envois).
export function aValiderPar(moi: number | SQL, aujourdhui: string, maintenant: string): SQL<number> {
	const equipe = sql`d.equipe_id`;
	const m = maintenant.slice(0, 16);
	const deLEquipe = tient(sql`a.personne_id = ${moi}`, "'chef_equipe'", equipe, aujourdhui);
	const duCentre = tient(sql`a.personne_id = ${moi}`, "'chef_centre', 'chef_centre_adjoint'", null, aujourdhui);
	// Une demande au chef (quiTranche) : le chef de garde de l'équipe, le chef de centre et l'adjoint ensemble ; un départ jusqu'à sa fin.
	return sql<number>`(select count(*) from demande_remplacement d where d.demandeur_id <> ${moi} and ((d.au_chef is null and (d.etat = 'a_valider' or (d.court = 1 and d.etat = 'conclue' and d.manque is not null)) and d.debut > ${m} and coalesce(d.remplacant_id, 0) <> ${moi} and (
		${deLEquipe}
		or (${duCentre}
			and not ${tient(sql`a.personne_id <> d.demandeur_id and a.personne_id <> coalesce(d.remplacant_id, 0)`, "'chef_equipe'", equipe, aujourdhui)})))
		or (d.au_chef is not null and d.etat = 'a_valider' and (d.debut > ${m} or (d.au_chef = 'partir' and json_extract(d.periodes, '$[#-1].fin') > ${m})) and (${deLEquipe} or ${duCentre}))))`;
}

// Les demandes qui attendent la réponse d'une personne (« Pour moi ») : la règle de vue() (lectures.ts), en SQL, pour l'en-tête
// des pages (Moi, Planning) sans requête de plus. Reçue et pas refusée, à venir, pas la sienne, ouverte ou adressée à elle ;
// un non-opérationnel ne se voit rien proposer.
export const aRepondrePar = (moi: number | SQL, maintenant: string): SQL<number> =>
	sql<number>`(select count(*) from demande_remplacement d where d.etat = 'attente' and d.debut > ${maintenant.slice(0, 16)} and d.demandeur_id <> ${moi} and coalesce(d.cible_id, ${moi}) = ${moi}
		and exists (select 1 from destinataire_remplacement x where x.demande_id = d.id and x.personne_id = ${moi} and x.refuse_le is null)
		and exists (select 1 from personne o where o.id = ${moi} and o.statut = 'operationnel'))`;
