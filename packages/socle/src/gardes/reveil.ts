import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { instruction } from '../base.ts';
import { ajouterJours, exigerDateHeure } from '../dates.ts';
import { ligneJournal, ligneJournalSi } from '../journal.ts';
import type { Reglage } from '../planning/calendrier.ts';
import { lireContexte } from '../remplacements/contexte.ts';
import { texteTranche } from '../remplacements/tranches.ts';
import { alerteGarde, gardeArmement, journal } from '../schema.ts';
import { gardesDe } from './calcul.ts';
import { ACTION_MISE_EN_SERVICE, avisArmementPour, chefsDeLaGarde, ecrituresGardes } from './ecritures.ts';

// À son propre réveil, 7 h 50 (et 8 h 20 si celui de 7 h 50 a manqué), à part des tâches de 8 h : toute la fenêtre des 7 jours est refaite,
// le jour qui y entre compris. Une marque au journal par jour dit que c'est fait.
// Une garde qui entre déjà non armée est signalée (une seule fois, comme à l'écriture). Le premier réveil met l'armement en service :
// un récapitulatif dans la cloche des chefs, sans sonnerie, au lieu des urgences.
const PASSAGES = ['07:50', '08:20'];
export const ACTION_DU_MATIN = 'armement_du_matin';

export async function gardesDuMatin(base: Base, maintenant: string, reglage: Reglage): Promise<number> {
	exigerDateHeure(maintenant, 'Date');
	const m = maintenant.slice(0, 16);
	if (!PASSAGES.includes(m.slice(11, 16))) return 0;
	// Déjà fait aujourd'hui : rien.
	const [fait] = await base.select({ un: sql`1` }).from(journal).where(and(eq(journal.action, ACTION_DU_MATIN), gte(journal.quand, `${m.slice(0, 10)}T00:00`), lt(journal.quand, `${ajouterJours(m.slice(0, 10), 1)}T00:00`))).limit(1);
	if (fait) return 0;
	const ctx = await lireContexte(base, maintenant, reglage);
	const tranches = gardesDe(ctx);
	const non = tranches.filter((t) => t.morceaux.some((x) => !x.arme));
	const pasEnService = sql`not exists (select 1 from ${journal} where ${journal.action} = ${ACTION_MISE_EN_SERVICE})`;
	// Le récapitulatif : à chacun, les gardes non armées qui le concernent.
	const parChef = new Map<number, string[]>();
	for (const t of non) for (const id of chefsDeLaGarde(ctx.chefs, t.equipeId)) parChef.set(id, [...(parChef.get(id) ?? []), texteTranche(t)]);
	const recapitulatif = [...parChef].flatMap(([id, gardes]) => {
		const liste = gardes.length === 1 ? gardes[0]! : `${gardes.slice(0, -1).join(', ')} et ${gardes.at(-1)}`;
		const texte = `${gardes.length === 1 ? 'Une garde non armée' : `${gardes.length} gardes non armées`} dans les 7 jours, ${liste}.`;
		return avisArmementPour(base, [id], { titre: 'Armement des gardes', texte, url: '/remplacements' }, m, pasEnService);
	});
	const calculees = JSON.stringify(tranches.map((t) => t.debut));
	await base.batch([
		// Les morceaux sont tous refaits ; une alerte d'une tranche passée ou disparue s'efface.
		instruction(base, sql`delete from ${gardeArmement}`),
		instruction(base, sql`delete from ${alerteGarde} where ${alerteGarde.fin} <= ${m} or ${alerteGarde.tranche} not in (select value from json_each(${calculees}))`),
		...recapitulatif,
		...ecrituresGardes(base, ctx, tranches, m),
		ligneJournalSi(base, { acteur: 'planning', action: ACTION_MISE_EN_SERVICE, cibleType: 'garde', cibleId: null }, m, pasEnService),
		ligneJournal(base, { acteur: 'planning', action: ACTION_DU_MATIN, cibleType: 'garde', cibleId: null }, m)
	] as unknown as Parameters<Base['batch']>[0]);
	return non.length;
}
