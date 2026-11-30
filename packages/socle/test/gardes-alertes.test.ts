import { describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { gardesDuMatin } from '../src/gardes/reveil.ts';
import { recalculerGardes, texteDesPlaces } from '../src/gardes/ecritures.ts';
import { abonnementPush, alerteGarde, avisArmement, envoiPush, gardeArmement, vacancesAgent } from '../src/schema.ts';
import { jeuGardes, maintenant, reglage } from './gardes-jeu.ts';

const MATIN = '2026-11-09T07:50';
// L'équipe 2 n'est pas armée de toute sa fin de semaine.
const EQUIPE_2 = ['2026-11-13T18:00', '2026-11-14T06:00', '2026-11-15T06:00'];

async function jeu() {
	const j = await jeuGardes();
	// Chacun a un téléphone abonné : on voit ce qui sonne.
	for (const id of Object.values(j.p)) await j.base.insert(abonnementPush).values({ personneId: id, endpoint: `https://push.exemple/${id}`, p256dh: 'x', auth: 'y', creeLe: maintenant });
	const avis = async () => (await j.base.select().from(avisArmement).orderBy(asc(avisArmement.id))).map((a) => ({ personneId: a.personneId, titre: a.titre, texte: a.texte, url: a.url, lue: a.lueLe !== null }));
	const sonneries = async () => (await j.base.select().from(envoiPush)).map((e) => JSON.parse(e.donnees) as { titre: string; texte: string });
	return { ...j, avis, sonneries };
}

describe('armement des gardes, alertes', () => {
	it('« un CA 1 agrès et deux agents »', () => {
		expect(texteDesPlaces(['ca1', 'agent', 'agent'])).toBe('un CA 1 agrès et deux agents');
		expect(texteDesPlaces(['ce', 'ce', 'cod1'])).toBe('deux CE et un conducteur');
		expect(texteDesPlaces(['ca2', 'ca2', 'ca1', 'ca1', 'cod1', 'cod1'])).toBe('deux CA tout engins, deux CA 1 agrès et deux conducteurs');
	});

	it('mise en service : un seul récapitulatif dans la cloche des chefs, sans sonnerie ; le second passage ne refait rien', async () => {
		const { base, p, avis, sonneries } = await jeu();
		expect(await gardesDuMatin(base, '2026-11-09T08:00', reglage)).toBe(0);
		expect(await gardesDuMatin(base, MATIN, reglage)).toBe(3);
		const texte = '3 gardes non armées dans les 7 jours, nuit du vendredi 13 novembre, 24 h du samedi 14 novembre et 24 h du dimanche 15 novembre.';
		// L'équipe 2 n'a pas de chef de garde : le chef de centre et l'adjoint.
		expect(await avis()).toEqual([p.chef, p.adjoint].map((personneId) => ({ personneId, titre: 'Armement des gardes', texte, url: '/remplacements', lue: false })));
		expect(await sonneries()).toEqual([]);
		expect((await base.select().from(gardeArmement)).length).toBe(7);
		expect((await base.select().from(alerteGarde)).map((a) => a.tranche)).toEqual(EQUIPE_2);
		// 8 h 20, après 7 h 50 : la marque du jour est lue, rien d'autre.
		const avant = base.requetes;
		expect(await gardesDuMatin(base, '2026-11-09T08:20', reglage)).toBe(0);
		expect(base.requetes - avant).toBe(1);
		expect((await avis()).length).toBe(2);
		expect(await sonneries()).toEqual([]);
	});

	it('une garde qui devient non armée : une urgence par tranche aux chefs (chef de garde, chef de centre, adjoint), une seule ; redevenue armée, une ligne et l’urgence rangée', async () => {
		const { base, p, avis, sonneries } = await jeu();
		await gardesDuMatin(base, MATIN, reglage);
		await base.delete(avisArmement);
		// Béa en vacances le mardi : la nuit de mardi perd son CE.
		await base.insert(vacancesAgent).values({ personneId: p.bea, annee: 2026, debut: '2026-11-10', fin: '2026-11-10' });
		await recalculerGardes(base, maintenant, reglage);
		const texte = 'Nuit du mardi 10 novembre, de 18 h à 6 h. Le VSAV n’est pas armé, il manque un CE.';
		expect(await avis()).toEqual([p.chef, p.adjoint, p.elodie].sort((a, b) => a - b).map((personneId) => ({ personneId, titre: 'Garde non armée', texte, url: '/remplacements?garde=2026-11-10T18:00', lue: false })));
		expect((await sonneries()).map((s) => s.texte)).toEqual([texte, texte, texte]);
		// Recalculé encore : rien de plus.
		await recalculerGardes(base, maintenant, reglage);
		expect((await avis()).length).toBe(3);
		await base.delete(vacancesAgent);
		await recalculerGardes(base, maintenant, reglage, [{ debut: '2026-11-10T20:00', fin: '2026-11-10T21:00' }]);
		const apres = await avis();
		expect(apres.slice(0, 3).every((a) => a.lue)).toBe(true);
		expect(apres.slice(3)).toEqual([p.chef, p.adjoint, p.elodie].sort((a, b) => a - b).map((personneId) => ({ personneId, titre: 'Garde de nouveau armée', texte: 'Nuit du mardi 10 novembre. Le VSAV est armé.', url: '/remplacements?garde=2026-11-10T18:00', lue: false })));
		expect((await sonneries()).length).toBe(3);
		expect((await base.select().from(alerteGarde)).map((a) => a.tranche)).toEqual(EQUIPE_2);
	});

	it('8 h 20 sans passage à 7 h 50 : la fenêtre est faite', async () => {
		const { base } = await jeu();
		expect(await gardesDuMatin(base, '2026-11-09T08:20', reglage)).toBe(3);
		expect((await base.select().from(gardeArmement)).length).toBe(7);
	});

	it('avant la mise en service, un recalcul n’envoie aucune urgence', async () => {
		const { base, p, avis } = await jeu();
		await base.insert(vacancesAgent).values({ personneId: p.bea, annee: 2026, debut: '2026-11-10', fin: '2026-11-10' });
		await recalculerGardes(base, maintenant, reglage);
		expect(await avis()).toEqual([]);
		expect((await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, '2026-11-10T18:00')))[0]).toMatchObject({ arme: 0, manque: '["ce"]' });
		// Redevenue armée, toujours hors service : ni ligne ni urgence.
		await base.delete(vacancesAgent);
		await recalculerGardes(base, maintenant, reglage);
		expect(await avis()).toEqual([]);
	});

	it('un morceau d’une ancienne tranche qui chevauche une tranche refaite s’efface, sans collision de clé', async () => {
		const { base } = await jeu();
		await gardesDuMatin(base, MATIN, reglage);
		// Une ligne laissée par une ancienne coupe (semaines changées) : même début qu'un morceau, autre tranche.
		await base.insert(gardeArmement).values({ debut: '2026-11-10T20:00', fin: '2026-11-10T22:00', tranche: '2026-11-10T20:00', trancheFin: '2026-11-10T22:00', equipeId: null, arme: 0, manque: '[]', candidats: '[]', calculeLe: MATIN });
		await recalculerGardes(base, maintenant, reglage, [{ debut: '2026-11-10T19:00', fin: '2026-11-10T19:30' }]);
		expect((await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, '2026-11-10T18:00'))).length).toBe(1);
		expect(await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, '2026-11-10T20:00'))).toEqual([]);
	});

	it('hors de la fenêtre : rien n’est lu', async () => {
		const { base } = await jeu();
		const avant = base.requetes;
		await recalculerGardes(base, maintenant, reglage, [{ debut: '2026-12-01T18:00', fin: '2026-12-02T06:00' }]);
		expect(base.requetes).toBe(avant);
	});
});
