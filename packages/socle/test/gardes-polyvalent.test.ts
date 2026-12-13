import { describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { gardesDuMatin } from '../src/gardes/reveil.ts';
import { recalculerGardes } from '../src/gardes/ecritures.ts';
import { gardesDe } from '../src/gardes/calcul.ts';
import { rejoindreGarde, retirerRenfort } from '../src/gardes/renforts.ts';
import { besoinsDe, gardesARejoindre, requeteBesoins, requeteRenforts } from '../src/gardes/lectures.ts';
import { candidats, disponible, lireContexte } from '../src/remplacements/contexte.ts';
import { demanderRemplacement } from '../src/remplacements/demandes.ts';
import { affectationEquipe, attribution, avisArmement, equipeSuivie, envoiPush, abonnementPush, gardeArmement, journal, personne, renfortGarde, responsabilite, responsabiliteDroit, vacancesAgent } from '../src/schema.ts';
import { jeuGardes, maintenant, reglage } from './gardes-jeu.ts';

// L'équipe 2 est d'astreinte du vendredi 13 novembre à 18 h ; sa nuit de vendredi n'est pas armée (il manque un agent).
const VENDREDI = { debut: '2026-11-13T18:00', fin: '2026-11-14T06:00' };
// L'équipe 1 est d'astreinte la nuit du mardi 10 novembre, armée.
const MARDI = { debut: '2026-11-10T18:00', fin: '2026-11-11T06:00' };

// Jules, de l'équipe 3, tient le rôle « Renfort polyvalent ». Chacun a un téléphone abonné.
async function jeu() {
	const j = await jeuGardes();
	const { base } = j;
	const [role] = await base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
	await base.insert(responsabiliteDroit).values({ responsabiliteId: role!.id, droit: 'RENFORT_POLYVALENT' });
	const [agent] = await base.select({ profilId: personne.profilId }).from(personne).where(eq(personne.id, j.p.chloe));
	const [jules] = await base.insert(personne).values({ email: 'jules@exemple.fr', prenom: 'Jules', nom: 'Test', profilId: agent!.profilId }).returning();
	await base.insert(attribution).values({ personneId: jules!.id, responsabiliteId: role!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	await base.insert(affectationEquipe).values({ personneId: jules!.id, equipeId: j.equipes[2]!, debut: '2026-01-01' });
	for (const id of [...Object.values(j.p), jules!.id]) await base.insert(abonnementPush).values({ personneId: id, endpoint: `https://push.exemple/${id}`, p256dh: 'x', auth: 'y', creeLe: maintenant });
	await gardesDuMatin(base, '2026-11-09T07:50', reglage);
	await base.batch([base.delete(avisArmement), base.delete(envoiPush)]);
	const avis = async () => (await base.select().from(avisArmement).orderBy(asc(avisArmement.id))).map((a) => ({ personneId: a.personneId, titre: a.titre, texte: a.texte }));
	const sonnent = async () => (await base.select({ personneId: abonnementPush.personneId, donnees: envoiPush.donnees }).from(envoiPush).innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId))).map((e) => ({ personneId: e.personneId, titre: (JSON.parse(e.donnees) as { titre: string }).titre }));
	const etat = async (debut: string) => (await base.select().from(gardeArmement).where(eq(gardeArmement.debut, debut)))[0];
	return { ...j, jules: jules!.id, avis, sonnent, etat };
}

describe('renfort polyvalent : jamais d’astreinte par son rôle', () => {
	it('ne compte dans aucune composition, reste libre pour les remplacements et candidat aux renforts, même s’il suit les équipes', async () => {
		const { base, p, jules, equipes } = await jeu();
		await base.insert(equipeSuivie).values(equipes.map((equipeId) => ({ personneId: jules, equipeId })));
		const ctx = await lireContexte(base, maintenant, reglage);
		const tranches = gardesDe(ctx);
		expect(tranches.flatMap((t) => t.morceaux.flatMap((m) => m.presents))).not.toContain(jules);
		expect(disponible(ctx, jules, [MARDI])).toBe(true);
		expect(candidats(ctx, p.alice, [MARDI]).map((c) => c.id)).toContain(jules);
		expect(tranches.find((t) => t.debut === VENDREDI.debut)!.morceaux[0]!.candidats).toContain(jules);
	});

	it('reçoit les demandes de remplacement comme tout agent libre', async () => {
		const { base, a, p, jules } = await jeu();
		const id = await demanderRemplacement(base, a(p.cyril), { periodes: [MARDI] }, maintenant, reglage);
		const ctx = await lireContexte(base, maintenant, reglage);
		const d = ctx.demandes.find((x) => x.id === id)!;
		expect(d).toBeDefined();
		expect(disponible(ctx, jules, [MARDI], id)).toBe(true);
	});
});

describe('renfort polyvalent : alertes', () => {
	it('« Garde non armée » sonne chez lui, quelle que soit l’équipe ; redevenue armée, une ligne sans sonnerie', async () => {
		const { base, p, jules, avis, sonnent } = await jeu();
		await base.insert(vacancesAgent).values({ personneId: p.bea, annee: 2026, debut: '2026-11-10', fin: '2026-11-10' });
		await recalculerGardes(base, maintenant, reglage);
		expect((await avis()).filter((x) => x.titre === 'Garde non armée').map((x) => x.personneId)).toContain(jules);
		expect((await sonnent()).filter((x) => x.personneId === jules).map((x) => x.titre)).toEqual(['Garde non armée']);
		await base.delete(vacancesAgent);
		await recalculerGardes(base, maintenant, reglage);
		expect((await avis()).filter((x) => x.titre === 'Garde de nouveau armée').map((x) => x.personneId)).toContain(jules);
		expect((await sonnent()).filter((x) => x.personneId === jules)).toHaveLength(1);
	});
});

describe('rejoindre une garde', () => {
	it('garde entière, sans accord : confirmé d’emblée, la garde est armée, le chef de garde est prévenu', async () => {
		const { base, a, p, jules, avis, sonnent, etat } = await jeu();
		expect(await etat(VENDREDI.debut)).toMatchObject({ arme: 0 });
		await rejoindreGarde(base, a(jules), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		expect(r).toMatchObject({ personneId: jules, ...VENDREDI, tranche: VENDREDI.debut, trancheFin: VENDREDI.fin, etat: 'confirme', trancheePar: `personne:${jules}`, trancheeLe: maintenant });
		expect(await etat(VENDREDI.debut)).toMatchObject({ arme: 1 });
		// L'équipe 2 n'a pas de chef de garde : le chef de centre et l'adjoint.
		const texte = 'Jules Test vient en renfort, nuit du vendredi 13 novembre, de 18 h à 6 h.';
		expect((await avis()).filter((x) => x.titre === 'Renfort annoncé')).toEqual([p.chef, p.adjoint].map((personneId) => ({ personneId, titre: 'Renfort annoncé', texte })));
		expect((await sonnent()).filter((x) => x.titre === 'Renfort annoncé').map((x) => x.personneId).sort()).toEqual([p.chef, p.adjoint].sort());
		expect(await base.select({ action: journal.action }).from(journal).where(eq(journal.action, 'rejoindre_garde'))).toHaveLength(1);
		// Au planning, sur la plaque et dans son agenda.
		expect(await requeteRenforts(base, '2026-11-13', '2026-11-13', jules)).toEqual([{ personneId: jules, ...VENDREDI, tranche: VENDREDI.debut, trancheFin: VENDREDI.fin, nom: 'Jules Test' }]);
	});

	it('quelques heures, ou un créneau à la minute, dans la garde ; le chef de garde de l’équipe est prévenu', async () => {
		const { base, a, p, jules, avis, etat } = await jeu();
		await rejoindreGarde(base, a(jules), { debut: '2026-11-10T19:00', fin: '2026-11-10T22:00' }, maintenant, reglage);
		await rejoindreGarde(base, a(jules), { debut: '2026-11-11T01:17', fin: '2026-11-11T06:00' }, maintenant, reglage);
		expect((await base.select().from(renfortGarde)).map((r) => [r.debut, r.fin, r.tranche])).toEqual([
			['2026-11-10T19:00', '2026-11-10T22:00', MARDI.debut],
			['2026-11-11T01:17', '2026-11-11T06:00', MARDI.debut]
		]);
		expect((await avis()).filter((x) => x.titre === 'Renfort annoncé').map((x) => x.personneId)).toEqual([p.elodie, p.elodie]);
		expect((await avis()).find((x) => x.titre === 'Renfort annoncé')!.texte).toBe('Jules Test vient en renfort, nuit du mardi 10 novembre, de 19 h à 22 h.');
		// Les morceaux de la garde suivent ses heures.
		expect(await etat('2026-11-10T19:00')).toMatchObject({ fin: '2026-11-10T22:00', arme: 1 });
	});

	it('se retire avant le début : le chef de garde est prévenu, la garde redevient non armée', async () => {
		const { base, a, jules, etat } = await jeu();
		await rejoindreGarde(base, a(jules), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		await retirerRenfort(base, a(jules), r!.id, '2026-11-10T09:00', reglage);
		expect(await etat(VENDREDI.debut)).toMatchObject({ arme: 0 });
		// Rejoindre de nouveau.
		await rejoindreGarde(base, a(jules), VENDREDI, '2026-11-10T09:00', reglage);
		expect(await etat(VENDREDI.debut)).toMatchObject({ arme: 1 });
	});

	it('réservé au titulaire du droit ; refusé à un inapte, à qui est d’astreinte, en vacances, engagé ou déjà en renfort', async () => {
		const { base, a, p, jules, conclu } = await jeu();
		await expect(rejoindreGarde(base, a(p.chloe), VENDREDI, maintenant, reglage)).rejects.toBeInstanceOf(RefusDroit);
		await expect(rejoindreGarde(base, { type: 'super', email: 'a@b.fr' }, VENDREDI, maintenant, reglage)).rejects.toBeInstanceOf(DonneeInvalide);
		await rejoindreGarde(base, a(jules), VENDREDI, maintenant, reglage);
		await expect(rejoindreGarde(base, a(jules), { debut: '2026-11-13T20:00', fin: '2026-11-13T23:00' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous venez déjà en renfort à ces heures'));
		await base.insert(vacancesAgent).values({ personneId: jules, annee: 2026, debut: '2026-11-10', fin: '2026-11-10' });
		await expect(rejoindreGarde(base, a(jules), MARDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous êtes en vacances ce jour-là'));
		await base.delete(vacancesAgent);
		await base.update(personne).set({ statut: 'inapte_temporaire' }).where(eq(personne.id, jules));
		await expect(rejoindreGarde(base, a(jules), MARDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Seul un agent opérationnel vient en renfort'));
		await base.update(personne).set({ statut: 'operationnel' }).where(eq(personne.id, jules));
		await conclu(p.cyril, jules, MARDI.debut, MARDI.fin);
		await expect(rejoindreGarde(base, a(jules), { debut: '2026-11-10T19:00', fin: '2026-11-10T22:00' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous êtes déjà engagé à ces heures'));
		// L'équipe 3 est d'astreinte la semaine du 20 novembre : sa propre garde.
		await expect(rejoindreGarde(base, a(jules), { debut: '2026-11-20T18:00', fin: '2026-11-21T06:00' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous êtes d’astreinte à ces heures'));
	});

	it('une garde commencée : il en rejoint le reste', async () => {
		const { base, a, jules } = await jeu();
		await rejoindreGarde(base, a(jules), { debut: '2026-11-10T20:30', fin: MARDI.fin }, '2026-11-10T20:00', reglage);
		expect((await base.select().from(renfortGarde)).map((r) => [r.debut, r.fin, r.tranche])).toEqual([['2026-11-10T20:30', MARDI.fin, MARDI.debut]]);
	});

	it('deux envois au même début : un seul renfort, l’autre refusé clairement', async () => {
		const { base, a, jules } = await jeu();
		const essais = await Promise.allSettled([rejoindreGarde(base, a(jules), VENDREDI, maintenant, reglage), rejoindreGarde(base, a(jules), VENDREDI, maintenant, reglage)]);
		expect(essais.filter((e) => e.status === 'fulfilled')).toHaveLength(1);
		expect(essais.find((e) => e.status === 'rejected')).toMatchObject({ reason: new DonneeInvalide('Vous venez déjà en renfort à ces heures') });
		expect(await base.select().from(renfortGarde)).toHaveLength(1);
	});

	it('fin d’année : la nuit du 31 décembre, jusqu’au matin du 1er janvier', async () => {
		const { base, a, jules } = await jeu();
		await rejoindreGarde(base, a(jules), { debut: '2026-12-31T18:00', fin: '2027-01-01T06:00' }, '2026-12-30T10:00', reglage);
		expect((await base.select().from(renfortGarde)).map((r) => [r.tranche, r.trancheFin])).toEqual([['2026-12-31T18:00', '2027-01-01T06:00']]);
	});

	it('heures refusées : passées, de moins d’une heure, hors d’une garde ou au-delà de sa fin', async () => {
		const { base, a, jules } = await jeu();
		const essai = (debut: string, fin: string) => rejoindreGarde(base, a(jules), { debut, fin }, maintenant, reglage);
		await expect(essai('2026-11-09T09:00', '2026-11-09T12:00')).rejects.toThrow(new DonneeInvalide('Choisissez des heures à venir'));
		await expect(essai('2026-11-10T19:00', '2026-11-10T19:30')).rejects.toThrow(new DonneeInvalide('Un renfort dure au moins 1 h'));
		await expect(essai('2026-11-10T22:00', '2026-11-10T20:00')).rejects.toThrow(new DonneeInvalide('La fin doit venir après le début'));
		await expect(essai('2026-11-10T08:00', '2026-11-10T12:00')).rejects.toThrow(new DonneeInvalide('Aucune garde à ces heures'));
		await expect(essai('2026-11-11T05:00', '2026-11-11T08:00')).rejects.toThrow(new DonneeInvalide('Le renfort doit finir mercredi 11 novembre à 6 h au plus tard'));
		await expect(essai('2026-11-10T19:00', 'n’importe quoi')).rejects.toThrow(new DonneeInvalide('Indiquez le début et la fin du renfort'));
		await expect(essai('2027-03-28T02:30', '2027-03-28T05:00')).rejects.toThrow(new DonneeInvalide('Cette heure n’existe pas cette nuit-là (passage à l’heure d’été)'));
		expect(await base.select().from(renfortGarde)).toEqual([]);
	});
});

describe('les gardes à rejoindre', () => {
	it('les gardes des 7 jours, toutes équipes, avec leur état et ses renforts ; les durées du remplacement court', async () => {
		const { base, a, jules } = await jeu();
		await rejoindreGarde(base, a(jules), { debut: '2026-11-10T19:00', fin: '2026-11-10T22:00' }, maintenant, reglage);
		// Les droits déjà lus (par le layout, dans une page) : une requête.
		await gardesARejoindre(base, a(jules), maintenant);
		base.requetes = 0;
		const { gardes, durees } = await gardesARejoindre(base, a(jules), maintenant);
		expect(base.requetes).toBe(1);
		expect(durees).toEqual([2, 3]);
		expect(gardes.map((g) => [g.debut, g.equipe, g.arme])).toEqual([
			['2026-11-09T18:00', 'Équipe 1', true],
			[MARDI.debut, 'Équipe 1', true],
			// Le 11 novembre est férié : 24 h.
			['2026-11-11T06:00', 'Équipe 1', true],
			['2026-11-12T18:00', 'Équipe 1', true],
			[VENDREDI.debut, 'Équipe 2', false],
			['2026-11-14T06:00', 'Équipe 2', false],
			['2026-11-15T06:00', 'Équipe 2', false]
		]);
		expect(gardes[1]).toMatchObject({ fin: MARDI.fin, miens: [{ debut: '2026-11-10T19:00', fin: '2026-11-10T22:00' }] });
		expect(gardes[4]).toMatchObject({ manque: ['agent'], miens: [] });
	});

	it('réservé au titulaire du droit ; sans les gardes de sa propre équipe', async () => {
		const { base, a, p, jules, equipes } = await jeu();
		await expect(gardesARejoindre(base, a(p.chloe), maintenant)).rejects.toBeInstanceOf(RefusDroit);
		await base.insert(affectationEquipe).values({ personneId: jules, equipeId: equipes[1]!, debut: '2026-11-01' });
		expect((await gardesARejoindre(base, a(jules), maintenant)).gardes.map((g) => g.equipe)).toEqual(['Équipe 1', 'Équipe 1', 'Équipe 1', 'Équipe 1']);
	});

	it('la carte « Gardes à armer » le dit polyvalent : il rejoint au lieu de proposer', async () => {
		const { base, p, jules } = await jeu();
		const [mien] = besoinsDe(await requeteBesoins(base, jules, maintenant), jules);
		expect(mien).toMatchObject({ debut: VENDREDI.debut, peutVenir: true, polyvalent: true });
		const [autre] = besoinsDe(await requeteBesoins(base, p.chloe, maintenant), p.chloe);
		expect(autre).toMatchObject({ peutVenir: true, polyvalent: false });
	});
});
