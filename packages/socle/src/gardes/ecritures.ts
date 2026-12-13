import { and, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Base } from '../base.ts';
import { instruction } from '../base.ts';
import { LIBELLES_POSTE, type Poste } from '../armement.ts';
import { ajouterJours } from '../dates.ts';
import { mettreEnFile } from '../notifications.ts';
import type { Periode, Reglage } from '../planning/calendrier.ts';
import { engagesDe, lireContexte, periodesDe, type Chef, type Contexte, type LigneDemande } from '../remplacements/contexte.ts';
import { chevauche, dePlage, texteTranche } from '../remplacements/tranches.ts';
import { alerteGarde, avisArmement, gardeArmement, journal, personne } from '../schema.ts';
import { fenetreGardes, gardesDe, type TrancheGarde } from './calcul.ts';

// L'état des gardes, écrit dans le batch du geste qui le change (sous sa condition `si`), au réveil du matin, et ce qui en prévient les chefs.
// Une urgence par tranche tant qu'elle reste non armée (`alerte_garde`) ; redevenue armée, une ligne dans la cloche et l'urgence lue.
// Avant la mise en service (le premier réveil, marqué au journal), aucune urgence : le réveil en fait un récapitulatif.

export const ACTION_MISE_EN_SERVICE = 'armement_en_service';
const enService = sql`exists (select 1 from ${journal} where ${journal.action} = ${ACTION_MISE_EN_SERVICE})`;
const alertee = (tranche: string) => sql`exists (select 1 from ${alerteGarde} where ${alerteGarde.tranche} = ${tranche})`;
const et = (...conditions: (SQL | undefined)[]) => {
	const c = conditions.filter((x): x is SQL => x !== undefined);
	return c.length === 0 ? sql`1` : sql.join(c, sql` and `);
};
const parmi = (ids: number[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;

export const urlGarde = (tranche: string) => `/remplacements?garde=${tranche}`;

// Le chef de garde de l'équipe, le chef de centre et l'adjoint : tous, sans en écarter un.
export const chefsDeLaGarde = (chefs: Chef[], equipeId: number) => [...new Set(chefs.filter((c) => (c.systeme === 'chef_equipe' && c.equipeId === equipeId) || c.systeme === 'chef_centre' || c.systeme === 'chef_centre_adjoint').map((c) => c.personneId))];

const NOMBRES = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'];
// « un CA 1 agrès et deux agents ».
export function texteDesPlaces(manque: Poste[]): string {
	const parties = [...new Set(manque)].map((x) => {
		const n = manque.filter((y) => y === x).length;
		// Seuls « conducteur » et « agent » prennent un s : « deux CA 1 agrès », « deux CE ».
		return `${NOMBRES[n - 1] ?? n} ${LIBELLES_POSTE[x]}${n > 1 && (x === 'cod1' || x === 'agent') ? 's' : ''}`;
	});
	return parties.length <= 1 ? (parties[0] ?? '') : `${parties.slice(0, -1).join(', ')} et ${parties.at(-1)}`;
}
const majuscule = (t: string) => `${t[0]!.toUpperCase()}${t.slice(1)}`;
// Ce qui manque sur la tranche : pour chaque poste, le plus grand manque d'un morceau.
export const manqueDe = (t: { morceaux: { arme: boolean; manque: Poste[] }[] }): Poste[] => {
	const non = t.morceaux.filter((m) => !m.arme);
	const postes = [...new Set(non.flatMap((m) => m.manque))];
	return postes.flatMap((p) => Array.from({ length: Math.max(...non.map((m) => m.manque.filter((x) => x === p).length)) }, () => p));
};
// « Nuit du vendredi 13 novembre, de 18 h à 6 h. Le VSAV n’est pas armé, il manque un agent. »
export function texteAlerte(t: TrancheGarde, temoin: string): string {
	const heures = t.morceaux.filter((m) => !m.arme).map(dePlage);
	return `${majuscule(texteTranche(t))}, ${heures.join(' et ')}. Le ${temoin} n’est pas armé, il manque ${texteDesPlaces(manqueDe(t))}.`;
}

// Les écritures d'un état calculé : ses morceaux remplacent ceux des mêmes tranches, puis les alertes. `recapitulatif` : au réveil.
export function ecrituresGardes(base: Base, ctx: Pick<Contexte, 'chefs' | 'temoin' | 'polyvalents'>, tranches: TrancheGarde[], maintenant: string, si?: SQL): BatchItem<'sqlite'>[] {
	if (tranches.length === 0) return [];
	const lignes = tranches.flatMap((t) => t.morceaux.map((m) => ({ debut: m.debut, fin: m.fin, tranche: t.debut, trancheFin: t.fin, equipeId: t.equipeId, arme: m.arme ? 1 : 0, manque: JSON.stringify(m.manque), candidats: JSON.stringify(m.candidats) })));
	const ecritures: BatchItem<'sqlite'>[] = [
		// Tout morceau qui chevauche une tranche refaite s'efface, quelle que soit sa tranche d'avant (semaines changées) : aucun reste,
		// et aucune clé déjà prise à l'insertion, qui ferait échouer le batch du geste.
		instruction(
			base,
			sql`delete from ${gardeArmement} where exists (select 1 from json_each(${JSON.stringify(tranches.map((t) => ({ debut: t.debut, fin: t.fin })))}) t where ${gardeArmement.debut} < json_extract(t.value, '$.fin') and ${gardeArmement.fin} > json_extract(t.value, '$.debut')) and ${et(si)}`
		),
		// Une seule valeur liée pour toutes les lignes (D1 : 100 paramètres au plus par requête).
		instruction(
			base,
			sql`insert into ${gardeArmement} (debut, fin, tranche, tranche_fin, equipe_id, arme, manque, candidats, calcule_le) select json_extract(value, '$.debut'), json_extract(value, '$.fin'), json_extract(value, '$.tranche'), json_extract(value, '$.trancheFin'), json_extract(value, '$.equipeId'), json_extract(value, '$.arme'), json_extract(value, '$.manque'), json_extract(value, '$.candidats'), ${maintenant} from json_each(${JSON.stringify(lignes)}) where ${et(si)} on conflict (debut) do update set fin = excluded.fin, tranche = excluded.tranche, tranche_fin = excluded.tranche_fin, equipe_id = excluded.equipe_id, arme = excluded.arme, manque = excluded.manque, candidats = excluded.candidats, calcule_le = excluded.calcule_le`
		)
	];
	const temoin = ctx.temoin.nom;
	for (const t of tranches) {
		// Les alertes de la garde vont aussi aux titulaires du renfort polyvalent, toutes équipes.
		const chefs = [...new Set([...chefsDeLaGarde(ctx.chefs, t.equipeId), ...ctx.polyvalents])];
		const url = urlGarde(t.debut);
		if (t.morceaux.some((m) => !m.arme)) {
			const nouvelle = et(si, enService, sql`not ${alertee(t.debut)}`);
			const donnees = { titre: 'Garde non armée', texte: texteAlerte(t, temoin), url, tag: `urgence:garde:${t.debut}` };
			ecritures.push(...avisArmementPour(base, chefs, donnees, maintenant, nouvelle), mettreEnFile(base, chefs, 'urgences', donnees, maintenant, nouvelle, 'armement'));
			ecritures.push(instruction(base, sql`insert into ${alerteGarde} (tranche, fin, cree_le) select ${t.debut}, ${t.fin}, ${maintenant} where ${et(si)} on conflict do nothing`));
		} else {
			// Hors service, rien : pas plus de ligne que d'urgence.
			const etait = et(si, enService, alertee(t.debut));
			// L'urgence se range (lue), puis une ligne simple, sans sonnerie.
			ecritures.push(instruction(base, sql`update ${avisArmement} set lue_le = ${maintenant} where ${avisArmement.url} = ${url} and ${avisArmement.lueLe} is null and ${etait}`));
			ecritures.push(...avisArmementPour(base, chefs, { titre: 'Garde de nouveau armée', texte: `${majuscule(texteTranche(t))}. Le ${temoin} est armé.`, url }, maintenant, etait));
			ecritures.push(instruction(base, sql`delete from ${alerteGarde} where ${alerteGarde.tranche} = ${t.debut} and ${et(si)}`));
		}
	}
	return ecritures;
}

// La ligne de la cloche, pour chacun de ces agents, si la condition tient.
export function avisArmementPour(base: Base, ids: number[], a: { titre: string; texte: string; url: string }, maintenant: string, si?: SQL) {
	if (ids.length === 0) return [];
	return [
		base.insert(avisArmement).select(
			base
				.select({ id: sql<number | null>`null`.as('id'), personneId: personne.id, titre: sql<string>`${a.titre}`.as('titre'), texte: sql<string>`${a.texte}`.as('texte'), url: sql<string>`${a.url}`.as('url'), creeLe: sql<string>`${maintenant}`.as('cree_le'), lueLe: sql<string | null>`null`.as('lue_le') })
				.from(personne)
				.where(and(sql`${personne.id} in ${parmi(ids)}`, si))
		)
	];
}

// Les périodes d'une demande.
const periodesDuGeste = (d: LigneDemande) => [...periodesDe(d.periodes), ...periodesDe(d.periodesCible)];
const touche = (maintenant: string, periodes: Periode[]) => periodes.some((p) => chevauche(p, fenetreGardes(maintenant)));

// Un geste sur une demande (lue dans `ctx`) : l'état d'après, calculé sur le contexte déjà lu, la demande remplacée par `apres`.
// Rien si la demande ne touche pas la fenêtre des 7 jours.
// Plusieurs demandes à la fois : une partie prise et sa demande d'origine (décision 0055).
export function gardesApresDemande(base: Base, ctx: Contexte, apres: LigneDemande | LigneDemande[], maintenant: string, si: SQL) {
	const liste = Array.isArray(apres) ? apres : [apres];
	const periodes = liste.flatMap(periodesDuGeste);
	if (!touche(ctx.maintenant, periodes)) return [];
	const demandes = [...ctx.demandes.filter((d) => !liste.some((x) => x.id === d.id)), ...liste];
	const ctxApres: Contexte = { ...ctx, demandes, engages: engagesDe(demandes) };
	return ecrituresGardes(base, ctxApres, gardesDe(ctxApres, periodes), maintenant, si);
}

// Après un fait écrit ailleurs (vacances, aptitude, équipe, fête, été, réglage) : relu, recalculé et écrit. `periodes` : celles touchées
// (toute la fenêtre sans elles). Rien n'est lu si elles ne touchent pas la fenêtre.
export async function recalculerGardes(base: Base, maintenant: string, reglage: Reglage, periodes?: Periode[]): Promise<void> {
	if (periodes && !touche(maintenant.slice(0, 16), periodes)) return;
	const ctx = await lireContexte(base, maintenant, reglage);
	const ecritures = ecrituresGardes(base, ctx, gardesDe(ctx, periodes), maintenant.slice(0, 16));
	if (ecritures.length > 0) await base.batch(ecritures as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
}

// Les dates d'un fait qui ne se dit qu'en jours (vacances, aptitude) : de la veille au lendemain, pour couvrir les nuits.
export const joursTouches = (debut: string, fin: string): Periode[] => [{ debut: `${ajouterJours(debut, -1)}T00:00`, fin: `${ajouterJours(fin, 2)}T00:00` }];
