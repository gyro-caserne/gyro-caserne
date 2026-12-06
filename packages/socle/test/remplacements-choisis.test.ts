import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { publierAnnee, reglerRoulement } from '../src/planning/annee.ts';
import { enTeteDe } from '../src/notifications.ts';
import { aNePasManquer } from '../src/a-ne-pas-manquer.ts';
import { remplacementsDuMoment } from '../src/remplacements/moment.ts';
import { demandeVue, pourDemanderCourt, remplacementsDe } from '../src/remplacements/lectures.ts';
import { prendrePartie } from '../src/remplacements/partage.ts';
import { accepterDemande, annulerDemande, demanderCreneau, demanderRemplacement, demanderRemplacementCourt, desister, ouvrirATous, refuserDemande, refuserValidation } from '../src/remplacements/demandes.ts';
import { abonnementPush, affectationEquipe, aptitude, aptitudeAgent, attribution, avisRemplacement, demandeRemplacement, destinataireRemplacement, envoiPush, equipe, gardeArmement, journal, personne, profil, responsabilite } from '../src/schema.ts';
import { remplacementsAuDepart } from '../src/remplacements/depart.ts';
import { enregistrerFete } from '../src/planning/fetes.ts';
import { baseDeTest } from './base-de-test.ts';

const reglage = centreExemple.astreinte;
const maintenant = '2026-11-01T10:00';
// Semaine du vendredi 6 novembre : équipe 1.
const nuitLundi9 = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' };
const nuitMardi10 = { debut: '2026-11-10T18:00', fin: '2026-11-11T06:00' };

// Chef de centre (sans équipe) ; équipe 1 : Alice (CA1), David, Élodie (chef de garde) ; Bruno (équipe 2) ; Chloé (équipe 3, CA1).
// Libres le lundi 9 au soir : le chef, Bruno et Chloé. Alice coche Bruno et Chloé.
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const ids = (await base.select().from(equipe).orderBy(equipe.ordreRotation)).map((e) => e.id);
	const roles = await base.select().from(responsabilite);
	const role = (systeme: string) => roles.find((r) => r.systeme === systeme)!.id;
	const nouvelle = async (prenom: string, equipeNo: number | null) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		if (equipeNo) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId: ids[equipeNo - 1]!, debut: '2026-01-01' });
		await base.insert(abonnementPush).values({ personneId: p!.id, endpoint: `https://fcm.googleapis.com/${prenom}`, p256dh: 'a', auth: 'b', creeLe: maintenant });
		return p!.id;
	};
	const nommer = (personneId: number, systeme: string, equipeId: number | null) =>
		base.insert(attribution).values({ personneId, responsabiliteId: role(systeme), perimetreType: equipeId === null ? 'centre' : 'equipe', perimetreId: equipeId, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const chef = await nouvelle('Chef', null);
	await nommer(chef, 'chef_centre', null);
	const alice = await nouvelle('Alice', 1);
	const david = await nouvelle('David', 1);
	const elodie = await nouvelle('Elodie', 1);
	await nommer(elodie, 'chef_equipe', ids[0]!);
	const bruno = await nouvelle('Bruno', 2);
	const chloe = await nouvelle('Chloe', 3);
	const [ca1] = await base.select().from(aptitude).where(eq(aptitude.nom, 'CA1'));
	for (const p of [alice, chloe]) await base.insert(aptitudeAgent).values({ personneId: p, aptitudeId: ca1!.id, obtenueLe: '2020-01-01' });
	const qui = { type: 'super', email: 'a@b.fr' } as const;
	await reglerRoulement(base, qui, 2026, ids, maintenant);
	await publierAnnee(base, qui, 2026, maintenant);
	const a = (id: number): Acteur => ({ type: 'personne', id });
	const avisDe = async (id: number) => (await base.select().from(avisRemplacement).where(eq(avisRemplacement.personneId, id))).map((x) => x.quoi);
	const demande = async (id: number) => (await base.select().from(demandeRemplacement).where(eq(demandeRemplacement.id, id)))[0]!;
	const destinataires = async (id: number) => (await base.select().from(destinataireRemplacement).where(eq(destinataireRemplacement.demandeId, id))).map((x) => x.personneId).sort();
	const envoisDe = async (id: number) =>
		(await base.select({ donnees: envoiPush.donnees }).from(envoiPush).innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId)).where(eq(abonnementPush.personneId, id))).map((e) => JSON.parse(e.donnees) as { titre: string; texte: string });
	const n = { chef, alice, david, elodie, bruno, chloe };
	// Alice demande la nuit du lundi 9 à Bruno et Chloé.
	const aBrunoEtChloe = (periodes = [nuitLundi9], quand = maintenant) => demanderRemplacement(base, a(alice), { periodes, cibleId: null, choisis: [bruno, chloe] }, quand, reglage);
	return { base, alice: a(alice), david: a(david), elodie: a(elodie), bruno: a(bruno), chloe: a(chloe), chef: a(chef), n, avisDe, demande, destinataires, envoisDe, aBrunoEtChloe };
}

describe('plusieurs collègues cochés : l’envoi', () => {
	it('seuls les cochés la reçoivent, avec la même notification', async () => {
		const { base, n, aBrunoEtChloe, demande, destinataires, avisDe, envoisDe } = await jeu();
		const id = await aBrunoEtChloe();
		expect(await demande(id)).toMatchObject({ cibleId: null, choisis: JSON.stringify([n.bruno, n.chloe]), etat: 'attente' });
		expect(await destinataires(id)).toEqual([n.bruno, n.chloe].sort());
		expect(await avisDe(n.bruno)).toEqual(['recue']);
		expect(await avisDe(n.chef)).toEqual([]);
		expect(await envoisDe(n.chloe)).toEqual([expect.objectContaining({ titre: 'Demande de remplacement', texte: 'Alice Test, nuit du lundi 9 novembre' })]);
		expect(await envoisDe(n.chef)).toEqual([]);
		const [ligne] = await base.select().from(journal).where(eq(journal.action, 'demander_remplacement'));
		expect(JSON.parse(ligne!.details!)).toMatchObject({ ciblee: false, choisis: 2, destinataires: 2 });
	});

	it('de 22 h à 7 h, la cloche seule, comme pour tous', async () => {
		const { n, aBrunoEtChloe, avisDe, envoisDe } = await jeu();
		await aBrunoEtChloe([nuitLundi9], '2026-11-01T23:00');
		expect(await avisDe(n.bruno)).toEqual(['recue']);
		expect(await envoisDe(n.bruno)).toEqual([]);
	});

	it('un seul coché : exactement le collègue précis d’aujourd’hui', async () => {
		const { base, alice, n, demande, destinataires } = await jeu();
		const id = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId: null, choisis: [n.bruno] }, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ cibleId: n.bruno, choisis: null });
		expect(await destinataires(id)).toEqual([n.bruno]);
		const [ligne] = await base.select().from(journal).where(eq(journal.action, 'demander_remplacement'));
		expect(JSON.parse(ligne!.details!)).toEqual({ periodes: 1, ciblee: true, destinataires: 1 });
	});

	it('refuse un envoi fabriqué : collègue pris, soi, inconnu, doublon, liste vide ou trop longue', async () => {
		const { base, alice, n } = await jeu();
		const envoi = (choisis: unknown, cibleId: number | null = null) => demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId, choisis: choisis as number[] }, maintenant, reglage);
		const indisponible = new DonneeInvalide('Collègue indisponible sur ces périodes');
		// David est d'astreinte ce soir-là.
		await expect(envoi([n.bruno, n.david])).rejects.toThrow(indisponible);
		await expect(envoi([n.bruno, n.alice])).rejects.toThrow(indisponible);
		await expect(envoi([n.bruno, 9999])).rejects.toThrow(indisponible);
		await expect(envoi([n.bruno, '3'])).rejects.toThrow(indisponible);
		await expect(envoi([n.bruno, n.bruno])).rejects.toThrow(new DonneeInvalide('Collègue choisi deux fois'));
		await expect(envoi([])).rejects.toThrow(new DonneeInvalide('Choisissez au moins un collègue'));
		await expect(envoi('tous')).rejects.toThrow(new DonneeInvalide('Choisissez au moins un collègue'));
		await expect(envoi(Array.from({ length: 51 }, (_, i) => i + 1))).rejects.toThrow(new DonneeInvalide('Trop de collègues choisis'));
		await expect(envoi([n.bruno, n.chloe], n.bruno)).rejects.toThrow(new DonneeInvalide('Choisissez tout le monde, un collègue ou des collègues'));
		expect(await base.select().from(demandeRemplacement)).toEqual([]);
	});

	it('un créneau, à des collègues cochés', async () => {
		const { base, alice, n, demande, destinataires } = await jeu();
		const id = await demanderCreneau(base, alice, { debut: '2026-11-09T20:00', fin: '2026-11-09T23:00', cibleId: null, choisis: [n.chloe, n.chef] }, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ creneau: 1, choisis: JSON.stringify([n.chloe, n.chef]) });
		expect(await destinataires(id)).toEqual([n.chef, n.chloe].sort());
		await expect(demanderCreneau(base, alice, { debut: '2026-11-10T20:00', fin: '2026-11-10T23:00', cibleId: null, choisis: [n.chloe, n.david] }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Collègue indisponible sur ce créneau'));
	});
});

describe('plusieurs collègues cochés : ensuite', () => {
	it('« Pour moi » et le compteur de l’en-tête, pour les seuls cochés', async () => {
		const { base, bruno, chef, aBrunoEtChloe } = await jeu();
		const id = await aBrunoEtChloe();
		expect((await remplacementsDe(base, bruno, maintenant, reglage)).pourMoi.map((v) => v.id)).toEqual([id]);
		expect((await remplacementsDe(base, chef, maintenant, reglage)).pourMoi).toEqual([]);
		expect((await enTeteDe(base, bruno, '2026-11-01', maintenant)).remplacementsARepondre).toBe(1);
		expect((await enTeteDe(base, chef, '2026-11-01', maintenant)).remplacementsARepondre).toBe(0);
		expect(JSON.stringify(await aNePasManquer(base, bruno, '2026-11-01', maintenant))).toContain('Alice');
		expect(JSON.stringify(await aNePasManquer(base, chef, '2026-11-01', maintenant))).not.toContain('Alice');
	});

	it('un coché refuse : les autres l’ont encore ; le dernier refuse : refusée, le demandeur prévenu, il l’ouvre à tous', async () => {
		const { base, n, alice, bruno, chloe, chef, aBrunoEtChloe, demande, avisDe, destinataires } = await jeu();
		const id = await aBrunoEtChloe();
		await refuserDemande(base, bruno, id, maintenant, reglage);
		expect((await demande(id)).etat).toBe('attente');
		expect(await avisDe(n.alice)).toEqual([]);
		expect((await remplacementsDe(base, chloe, maintenant, reglage)).pourMoi.map((v) => v.id)).toEqual([id]);
		await refuserDemande(base, chloe, id, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'refusee', trancheePar: `personne:${n.chloe}` });
		expect(await avisDe(n.alice)).toEqual(['refusee']);
		const vue = await demandeVue(base, alice, id, maintenant, reglage);
		expect('demande' in vue && vue.demande?.gestes.ouvrir).toBe(true);
		await ouvrirATous(base, alice, id, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'attente', cibleId: null, choisis: null });
		expect(await destinataires(id)).toEqual([n.chef, n.bruno, n.chloe].sort());
		expect(await avisDe(n.chef)).toEqual(['recue']);
		// Bruno et Chloé avaient refusé : ils ne la revoient pas.
		await expect(accepterDemande(base, bruno, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
		expect(await accepterDemande(base, chef, id, maintenant, reglage)).toBe('a_valider');
	});

	it('« Ouvrir à tous » d’emblée, avant toute réponse ; puis plus offert', async () => {
		const { base, n, alice, aBrunoEtChloe, demande, destinataires, avisDe } = await jeu();
		const id = await aBrunoEtChloe();
		await ouvrirATous(base, alice, id, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'attente', choisis: null });
		expect(await destinataires(id)).toEqual([n.chef, n.bruno, n.chloe].sort());
		// Les cochés ne sont pas prévenus deux fois.
		expect(await avisDe(n.bruno)).toEqual(['recue']);
		const vue = await demandeVue(base, alice, id, maintenant, reglage);
		expect('demande' in vue && vue.demande?.gestes.ouvrir).toBe(false);
		await expect(ouvrirATous(base, alice, id, maintenant, reglage)).rejects.toThrow(DonneeInvalide);
	});

	it('le premier coché qui accepte remplace ; l’autre ne peut plus', async () => {
		const { base, n, chloe, bruno, aBrunoEtChloe, demande } = await jeu();
		const id = await aBrunoEtChloe();
		expect(await accepterDemande(base, chloe, id, maintenant, reglage)).toBe('conclue');
		expect(await demande(id)).toMatchObject({ etat: 'conclue', remplacantId: n.chloe });
		await expect(accepterDemande(base, bruno, id, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Déjà prise par un collègue'));
	});

	it('désistement : la demande repart aux cochés encore là ; s’il n’en reste aucun, refusée', async () => {
		const { base, n, alice, chloe, bruno, aBrunoEtChloe, demande, avisDe } = await jeu();
		const id = await aBrunoEtChloe();
		await accepterDemande(base, chloe, id, maintenant, reglage);
		await desister(base, chloe, id, maintenant, reglage);
		expect((await demande(id)).etat).toBe('attente');
		expect(await avisDe(n.bruno)).toEqual(['recue', 'recue']);
		expect(await avisDe(n.chef)).toEqual([]);
		// Chloé refuse, Bruno accepte puis se désiste : plus aucun coché.
		const deux = await aBrunoEtChloe([nuitMardi10]);
		await refuserDemande(base, chloe, deux, maintenant, reglage);
		await accepterDemande(base, bruno, deux, maintenant, reglage);
		await desister(base, bruno, deux, maintenant, reglage);
		expect(await demande(deux)).toMatchObject({ etat: 'refusee', remplacantId: null, motif: 'Désistement' });
		expect((await avisDe(n.alice)).filter((q) => q === 'desistement')).toHaveLength(2);
		const vue = await demandeVue(base, alice, deux, maintenant, reglage);
		expect('demande' in vue && vue.demande?.gestes.ouvrir).toBe(true);
	});

	it('refus du chef : sans coché restant, refusée', async () => {
		const { base, elodie, bruno, chloe, aBrunoEtChloe, demande } = await jeu();
		const id = await aBrunoEtChloe();
		await refuserDemande(base, chloe, id, maintenant, reglage);
		// Il manque CA1 à Bruno : à valider.
		expect(await accepterDemande(base, bruno, id, maintenant, reglage)).toBe('a_valider');
		await refuserValidation(base, elodie, id, null, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'refusee', remplacantId: null });
	});

	it('une partie prise : le reste va aux autres cochés, pas aux autres disponibles', async () => {
		const { base, n, chloe, bruno, aBrunoEtChloe, demande, destinataires, avisDe } = await jeu();
		const id = await aBrunoEtChloe();
		expect(await prendrePartie(base, chloe, id, { debut: '2026-11-09T18:00', fin: '2026-11-09T22:00' }, maintenant, reglage)).toBe('conclue');
		expect(await demande(id)).toMatchObject({ etat: 'attente', choisis: JSON.stringify([n.bruno, n.chloe]), periodes: JSON.stringify([{ debut: '2026-11-09T22:00', fin: '2026-11-10T06:00' }]) });
		expect(await destinataires(id)).toEqual([n.bruno, n.chloe].sort());
		expect(await avisDe(n.bruno)).toEqual(['recue', 'recue']);
		expect(await avisDe(n.chef)).toEqual([]);
		expect(await accepterDemande(base, bruno, id, maintenant, reglage)).toBe('a_valider');
	});

	it('relance la veille et expiration au début, comme une autre demande', async () => {
		const { base, n, aBrunoEtChloe, demande, avisDe } = await jeu();
		const id = await aBrunoEtChloe();
		expect(await remplacementsDuMoment(base, '2026-11-08T08:00')).toMatchObject({ relances: 1 });
		expect(await avisDe(n.alice)).toEqual(['relance']);
		await remplacementsDuMoment(base, '2026-11-09T18:00');
		expect((await demande(id)).etat).toBe('expiree');
	});

	it('annulée par le demandeur', async () => {
		const { base, alice, aBrunoEtChloe, demande } = await jeu();
		const id = await aBrunoEtChloe();
		await annulerDemande(base, alice, id, maintenant, reglage);
		expect((await demande(id)).etat).toBe('annulee');
	});
});

describe('plusieurs collègues cochés : parties, départ, fête, armement (review)', () => {
	const parties = async (base: Awaited<ReturnType<typeof jeu>>['base'], id: number) => (await base.select().from(demandeRemplacement)).filter((x) => x.origineId === id);

	it('une partie en cours : le refus des derniers cochés ne la fait pas passer « refusée » ; la partie rendue revient au reste, puis refusée', async () => {
		const { base, n, chloe, bruno, aBrunoEtChloe, demande, avisDe } = await jeu();
		const id = await aBrunoEtChloe();
		await prendrePartie(base, chloe, id, { debut: '2026-11-09T18:00', fin: '2026-11-09T22:00' }, maintenant, reglage);
		await refuserDemande(base, bruno, id, maintenant, reglage);
		await refuserDemande(base, chloe, id, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([{ debut: '2026-11-09T22:00', fin: '2026-11-10T06:00' }]) });
		expect(await avisDe(n.alice)).not.toContain('refusee');
		const [partie] = await parties(base, id);
		await desister(base, chloe, partie!.id, maintenant, reglage);
		// Les heures rendues reviennent au reste ; plus aucun coché ni partie : refusée, le demandeur peut l'ouvrir à tous.
		expect(await demande(id)).toMatchObject({ etat: 'refusee', periodes: JSON.stringify([nuitLundi9]) });
		expect((await demande(partie!.id)).etat).toBe('annulee');
	});

	it('une partie rendue alors que d’autres cochés restent : la demande repart en attente', async () => {
		const { base, chloe, aBrunoEtChloe, demande } = await jeu();
		const id = await aBrunoEtChloe();
		await prendrePartie(base, chloe, id, { debut: '2026-11-09T18:00', fin: '2026-11-09T22:00' }, maintenant, reglage);
		const [partie] = await parties(base, id);
		await desister(base, chloe, partie!.id, maintenant, reglage);
		expect((await demande(id)).etat).toBe('attente');
	});

	it('départ du remplaçant, dernier coché : refusée ; départ du demandeur : annulée', async () => {
		const { base, n, chloe, bruno, aBrunoEtChloe, demande } = await jeu();
		const id = await aBrunoEtChloe();
		await refuserDemande(base, bruno, id, maintenant, reglage);
		await accepterDemande(base, chloe, id, maintenant, reglage);
		await base.batch((await remplacementsAuDepart(base, n.chloe, maintenant)) as never);
		expect(await demande(id)).toMatchObject({ etat: 'refusee', remplacantId: null });
		// Un autre coché reste : elle repart en attente.
		const deux = await aBrunoEtChloe([nuitMardi10]);
		await accepterDemande(base, bruno, deux, maintenant, reglage);
		await base.batch((await remplacementsAuDepart(base, n.bruno, maintenant)) as never);
		expect((await demande(deux)).etat).toBe('attente');
		const trois = await aBrunoEtChloe([{ debut: '2026-11-12T18:00', fin: '2026-11-13T06:00' }]);
		await base.batch((await remplacementsAuDepart(base, n.alice, maintenant)) as never);
		expect((await demande(trois)).etat).toBe('annulee');
	});

	it('une fête du centre qui ôte l’astreinte : la demande à des cochés est annulée', async () => {
		const { base, chef, aBrunoEtChloe, demande } = await jeu();
		const id = await aBrunoEtChloe();
		const equipe2 = (await base.select().from(equipe).orderBy(equipe.ordreRotation))[1]!.id;
		await enregistrerFete(base, chef, { nom: 'Loto', debut: '2026-11-09T18:00', fin: '2026-11-10T06:00', equipeId: equipe2 }, maintenant, reglage, true);
		expect(await demande(id)).toMatchObject({ etat: 'annulee', motif: 'Fête du centre' });
	});

	it('armement : recalculé quand un coché prend une partie, puis se désiste', async () => {
		const { base, alice, chloe, n } = await jeu();
		const quand = '2026-11-05T10:00';
		const id = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], choisis: [n.bruno, n.chloe] }, quand, reglage);
		const morceaux = async () => (await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, nuitLundi9.debut))).map((x) => x.debut).sort();
		await prendrePartie(base, chloe, id, { debut: '2026-11-09T22:00', fin: '2026-11-10T02:00' }, quand, reglage);
		expect(await morceaux()).toEqual(['2026-11-09T18:00', '2026-11-09T22:00', '2026-11-10T02:00']);
		const [partie] = await parties(base, id);
		await desister(base, chloe, partie!.id, quand, reglage);
		expect(await morceaux()).toEqual(['2026-11-09T18:00']);
	});
});

describe('plusieurs collègues cochés : la page de la demande', () => {
	it('le demandeur voit les cochés, ceux qui ont refusé, et combien d’autres sont libres', async () => {
		const { base, n, alice, bruno, aBrunoEtChloe } = await jeu();
		const id = await aBrunoEtChloe();
		await refuserDemande(base, bruno, id, maintenant, reglage);
		const vue = await demandeVue(base, alice, id, maintenant, reglage);
		if (!('demande' in vue)) throw new Error('vue');
		expect(vue.demande?.choisis.map((q) => q.prenom)).toEqual(['Bruno', 'Chloe']);
		expect(vue.demande?.ouverte).toBe(false);
		expect(vue.refuses).toEqual([n.bruno]);
		expect(vue.autresLibres).toBe(1);
		expect(vue.disponibles).toEqual([]);
		// Un coché ne voit ni les autres refus ni les autres libres.
		const deChloe = await demandeVue(base, { type: 'personne', id: n.chloe }, id, maintenant, reglage);
		expect('demande' in deChloe && [deChloe.refuses, deChloe.autresLibres]).toEqual([[], 0]);
		// Ni les noms des autres cochés ; le chef de garde, lui, les voit.
		expect('demande' in deChloe && deChloe.demande?.choisis).toEqual([]);
		const deLElodie = await demandeVue(base, { type: 'personne', id: n.elodie }, id, maintenant, reglage);
		expect('demande' in deLElodie && deLElodie.demande?.choisis.map((q) => q.prenom)).toEqual(['Bruno', 'Chloe']);
	});
});

describe('plusieurs collègues cochés : quelques heures aujourd’hui', () => {
	// Lundi 9 novembre, 19 h 10 : Alice est d'astreinte depuis 18 h.
	const soir = '2026-11-09T19:10';

	it('seuls les cochés la reçoivent ; « Ouvrir à tous » prévient les autres disponibles, en pressant', async () => {
		const { base, n, alice, chloe, demande, destinataires, envoisDe } = await jeu();
		const id = await demanderRemplacementCourt(base, alice, { debut: '2026-11-10T02:00', duree: 2, choisis: [n.bruno, n.chloe] }, soir, reglage);
		expect(await demande(id)).toMatchObject({ court: 1, cibleId: null, choisis: JSON.stringify([n.bruno, n.chloe]) });
		expect(await destinataires(id)).toEqual([n.bruno, n.chloe].sort());
		await expect(demanderRemplacementCourt(base, alice, { debut: '2026-11-09T22:00', duree: 2, choisis: [n.david] }, soir, reglage)).rejects.toThrow(new DonneeInvalide('Collègue indisponible sur ces heures'));
		await ouvrirATous(base, alice, id, '2026-11-09T23:00', reglage);
		expect(await destinataires(id)).toEqual([n.chef, n.bruno, n.chloe].sort());
		// La nuit, l'avis d'un court sonne quand même.
		expect((await envoisDe(n.chef)).map((e) => e.titre)).toEqual(['Demande de remplacement']);
		expect(await accepterDemande(base, chloe, id, '2026-11-09T23:10', reglage)).toBe('conclue');
	});

	it('l’étape « À qui ? » : les collègues libres sur la plage choisie, s’il est possible', async () => {
		const { base, alice } = await jeu();
		const lu = await pourDemanderCourt(base, alice, soir, reglage, { debut: '2026-11-10T02:00', duree: 2 });
		expect(lu.plage).toEqual({ debut: '2026-11-10T02:00', fin: '2026-11-10T04:00' });
		// Ceux qui ont ses aptitudes en tête.
		expect(lu.candidats.map((c) => [c.prenom, c.manque])).toEqual([['Chloe', []], ['Bruno', ['CA1']], ['Chef', ['CA1']]]);
		for (const faux of [{ debut: '2026-11-10T05:00', duree: 2 }, { debut: '2026-11-09T19:00', duree: 2 }, { debut: '2026-11-10T02:00', duree: 5 }])
			expect(await pourDemanderCourt(base, alice, soir, reglage, faux)).toMatchObject({ plage: null, candidats: [] });
		expect(await pourDemanderCourt(base, alice, soir, reglage)).toMatchObject({ plage: null, candidats: [] });
	});

	it('un seul coché : une demande à ce seul collègue', async () => {
		const { base, n, alice, demande, destinataires, avisDe } = await jeu();
		const id = await demanderRemplacementCourt(base, alice, { debut: '2026-11-09T20:00', duree: 2, choisis: [n.chloe] }, soir, reglage);
		expect(await demande(id)).toMatchObject({ cibleId: n.chloe, choisis: null });
		expect(await destinataires(id)).toEqual([n.chloe]);
		// Il refuse : refusée, le demandeur prévenu, il peut l'ouvrir à tous.
		await refuserDemande(base, { type: 'personne', id: n.chloe }, id, soir, reglage);
		expect((await demande(id)).etat).toBe('refusee');
		expect(await avisDe(n.alice)).toEqual(['refusee']);
		const vue = await demandeVue(base, alice, id, soir, reglage);
		expect('demande' in vue && vue.demande?.gestes.ouvrir).toBe(true);
		await ouvrirATous(base, alice, id, soir, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'attente', cibleId: null });
		expect(await destinataires(id)).toEqual([n.chef, n.bruno, n.chloe].sort());
	});
});
