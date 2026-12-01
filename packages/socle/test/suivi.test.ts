import { desc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import { attribuer } from '../src/actions/attributions.ts';
import type { Acteur } from '../src/droits.ts';
import { RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { enTeteDe, filDeNotifications } from '../src/notifications.ts';
import { enregistrerManoeuvre } from '../src/planning/annee.ts';
import { feteCentre, journal, personne, profil, responsabilite } from '../src/schema.ts';
import { ACTIONS_SUIVI, actionsDuSujet, SUJETS_SUIVI, suiviDuCentre } from '../src/suivi.ts';
import { baseDeTest } from './base-de-test.ts';

const aujourdhui = '2026-11-18';
const superAdmin: Acteur = { type: 'super', email: 'admin@exemple.fr' };

// Claire Martin, cheffe de centre ; Rémi Leroy, adjoint ; Alice Agent.
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.typePersonne, 'agent'));
	const nouvelle = async (prenom: string, nom: string) => ({ type: 'personne' as const, id: (await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom, profilId: agent!.id }).returning())[0]!.id });
	const roles = await base.select().from(responsabilite);
	const nommer = (qui: { id: number }, systeme: string) => attribuer(base, superAdmin, { personneId: qui.id, responsabiliteId: roles.find((r) => r.systeme === systeme)!.id, perimetre: { type: 'centre' }, debut: '2026-01-01' }, '2026-01-01');
	const claire = await nouvelle('Claire', 'Martin');
	const remi = await nouvelle('Rémi', 'Leroy');
	const alice = await nouvelle('Alice', 'Agent');
	await nommer(claire, 'chef_centre');
	await nommer(remi, 'chef_centre_adjoint');
	await base.delete(journal);
	return { base, claire, remi, alice };
}

describe('la liste des actions suivies', () => {
	it('planning, nominations, réglages, fiches des agents, décisions sur les demandes, remplacements validés ; rien de privé', () => {
		for (const a of ['modifier_manoeuvre', 'annuler_manoeuvre', 'publier_annee', 'attribuer', 'terminer_attribution', 'creer_responsabilite', 'restaurer_responsabilite', 'creer_comite', 'modifier_droits_profil', 'creer_profil', 'renommer_profil', 'supprimer_profil', 'modifier_murs_ouverts', 'modifier_engin', 'modifier_ressource', 'regler_armement', 'deposer_ecusson', 'ajouter_personne', 'modifier_fiche', 'changer_statut', 'affecter_equipe', 'effacer_agent', 'prendre_habillement', 'refuser_habillement', 'livrer_habillement', 'signaler_anomalie', 'rendre_indisponible', 'remettre_en_service', 'clore_anomalie', 'accepter_reservation', 'refuser_reservation', 'valider_remplacement', 'refuser_validation', 'ajouter_fete', 'modifier_fete', 'supprimer_fete', 'noter_fete_centre'])
			expect(ACTIONS_SUIVI, a).toContain(a);
		for (const a of ['creer_conversation', 'modifier_mon_profil', 'publier', 'reserver', 'supprimer_commentaire', 'annuler_reservation', 'demander_remplacement', 'signaler_message', 'annoncer_manoeuvre']) expect(ACTIONS_SUIVI, a).not.toContain(a);
	});
});

describe('les sujets du suivi', () => {
	it('chaque action suivie a un sujet, un seul', () => {
		expect([...SUJETS_SUIVI]).toEqual(['planning', 'nominations', 'demandes', 'agents', 'reglages']);
		const toutes = SUJETS_SUIVI.flatMap((s) => actionsDuSujet(s));
		expect([...toutes].sort()).toEqual([...ACTIONS_SUIVI].sort());
		expect(actionsDuSujet('planning')).toContain('modifier_manoeuvre');
		expect(actionsDuSujet('nominations')).toContain('attribuer');
		expect(actionsDuSujet('demandes')).toEqual(expect.arrayContaining(['prendre_habillement', 'clore_anomalie', 'accepter_reservation', 'valider_remplacement']));
		expect(actionsDuSujet('agents')).toContain('changer_statut');
		expect(actionsDuSujet('reglages')).toContain('creer_comite');
	});
});

describe('suiviDuCentre', () => {
	it('les fêtes du centre : la fête nommée, le lien vers l’étape Fêtes', async () => {
		const { base, claire, remi } = await jeu();
		const [sainteBarbe] = await base.insert(feteCentre).values({ nom: 'Sainte-Barbe', debut: '2026-12-05T18:00', fin: '2026-12-06T02:00', equipeId: 1, creePar: `personne:${claire.id}`, creeLe: '2026-11-18T09:00' }).returning();
		await base.insert(journal).values([
			{ quand: '2026-11-18T10:00', acteur: `personne:${remi.id}`, action: 'ajouter_fete', cibleType: 'fete_centre', cibleId: sainteBarbe!.id },
			{ quand: '2026-11-18T11:00', acteur: `personne:${remi.id}`, action: 'supprimer_fete', cibleType: 'fete_centre', cibleId: 999 }
		]);
		const { lignes } = await suiviDuCentre(base, claire, aujourdhui);
		expect(lignes.map((l) => [l.phrase, l.lien])).toEqual([
			['a supprimé la fête', '/planning/preparer?etape=fetes'],
			['a ajouté la fête Sainte-Barbe', '/planning/preparer?etape=fetes']
		]);
	});

	it('réservé au chef de centre, à l’adjoint et au super administrateur', async () => {
		const { base, claire, remi, alice } = await jeu();
		await expect(suiviDuCentre(base, alice, aujourdhui)).rejects.toThrow(RefusDroit);
		await expect(suiviDuCentre(base, claire, aujourdhui)).resolves.toMatchObject({ lignes: [] });
		await expect(suiviDuCentre(base, remi, aujourdhui)).resolves.toMatchObject({ lignes: [] });
		await expect(suiviDuCentre(base, superAdmin, aujourdhui)).resolves.toMatchObject({ lignes: [] });
	});

	it('du plus récent au plus ancien, une phrase par action avec son auteur et le lien ; les actions privées n’y sont pas', async () => {
		const { base, claire, remi, alice } = await jeu();
		const id = await enregistrerManoeuvre(base, claire, { debut: '2026-12-06T08:30', theme: 'Feux de forêt', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, '2026-11-18T09:00');
		await base.insert(journal).values([
			{ quand: '2026-11-18T09:30', acteur: `personne:${alice.id}`, action: 'creer_conversation', cibleType: 'conversation', cibleId: 1 },
			{ quand: '2026-11-18T10:00', acteur: `personne:${remi.id}`, action: 'modifier_manoeuvre', cibleType: 'planning', cibleId: id },
			{ quand: '2026-11-18T11:00', acteur: `personne:${remi.id}`, action: 'changer_statut', cibleType: 'personne', cibleId: alice.id }
		]);
		const { lignes, suite } = await suiviDuCentre(base, claire, aujourdhui);
		expect(lignes.map((l) => [l.qui, l.phrase, l.lien])).toEqual([
			['Rémi Leroy', 'a changé le statut d’Alice Agent', `/agents/${alice.id}`],
			['Rémi Leroy', 'a modifié la manœuvre Feux de forêt', `/planning/preparer/manoeuvre?id=${id}`],
			['Claire Martin', 'a ajouté la manœuvre Feux de forêt', `/planning/preparer/manoeuvre?id=${id}`]
		]);
		expect(lignes[0]!.quand).toBe('2026-11-18T11:00');
		expect(suite).toBeNull();
	});

	it('un agent effacé ou une fiche disparue : « Ancien agent », sans erreur', async () => {
		const { base, claire, alice } = await jeu();
		await base.update(personne).set({ prenom: 'Ancien', nom: 'agent', effaceLe: aujourdhui }).where(eq(personne.id, alice.id));
		await base.insert(journal).values([
			{ quand: '2026-11-18T10:00', acteur: `personne:${alice.id}`, action: 'prendre_habillement', cibleType: 'demande_habillement', cibleId: 999 },
			{ quand: '2026-11-18T10:01', acteur: 'personne:9999', action: 'modifier_fiche', cibleType: 'personne', cibleId: 9999 }
		]);
		const { lignes } = await suiviDuCentre(base, claire, aujourdhui);
		expect(lignes.map((l) => [l.qui, l.phrase])).toEqual([
			['Ancien agent', 'a modifié la fiche d’un ancien agent'],
			['Ancien agent', 'a pris en compte une demande d’habillement']
		]);
	});

	it('25 lignes par page, et la suite', async () => {
		const { base, claire, alice } = await jeu();
		await base.insert(journal).values(Array.from({ length: 30 }, (_, i) => ({ quand: `2026-11-18T10:${String(i).padStart(2, '0')}`, acteur: `personne:${claire.id}`, action: 'changer_statut', cibleType: 'personne', cibleId: alice.id })));
		base.parametresMax = 0;
		const page = await suiviDuCentre(base, claire, aujourdhui);
		expect(page.lignes).toHaveLength(25);
		expect(page.suite).toBe(page.lignes.at(-1)!.id);
		const suite = await suiviDuCentre(base, claire, aujourdhui, { avant: page.suite! });
		expect(suite.lignes).toHaveLength(5);
		expect(suite.suite).toBeNull();
		expect(base.parametresMax).toBeLessThan(100);
	});
});

describe('le suivi : sujet, dernière visite, trois mois', () => {
	it('filtré par sujet en SQL : toujours 25 lignes, et la suite dans le sujet', async () => {
		const { base, claire, remi, alice } = await jeu();
		const ligne = (action: string, cibleType = 'personne') => ({ quand: '2026-11-18T10:00', acteur: `personne:${remi.id}`, action, cibleType, cibleId: alice.id });
		for (let i = 0; i < 3; i++) await base.insert(journal).values([...Array.from({ length: 10 }, () => ligne('changer_statut')), ligne('creer_comite', 'comite')]);
		const agents = await suiviDuCentre(base, claire, aujourdhui, { sujet: 'agents' });
		expect(agents.lignes).toHaveLength(25);
		expect(agents.lignes.every((l) => l.phrase.startsWith('a changé le statut'))).toBe(true);
		expect((await suiviDuCentre(base, claire, aujourdhui, { sujet: 'agents', avant: agents.suite! })).lignes).toHaveLength(5);
		const reglages = await suiviDuCentre(base, claire, aujourdhui, { sujet: 'reglages' });
		expect(reglages.lignes).toHaveLength(3);
		expect(reglages.suite).toBeNull();
		expect((await suiviDuCentre(base, claire, aujourdhui, { sujet: 'planning' })).lignes).toEqual([]);
	});

	it('la dernière visite est lue avant d’être marquée, à l’arrivée seulement ; ensuite, la marque voyage par l’adresse', async () => {
		const { base, claire, remi, alice } = await jeu();
		const ligne = { quand: '2026-11-18T10:00', acteur: `personne:${remi.id}`, action: 'changer_statut', cibleType: 'personne', cibleId: alice.id };
		expect((await suiviDuCentre(base, claire, aujourdhui)).vu).toBeNull();
		await base.insert(journal).values([ligne, ligne]);
		const premiere = await suiviDuCentre(base, claire, aujourdhui);
		expect(premiere.vu).toBeNull();
		await base.insert(journal).values([ligne]);
		const seconde = await suiviDuCentre(base, claire, aujourdhui);
		expect(seconde.vu).toBe(premiere.lignes[0]!.id);
		expect(seconde.lignes.filter((l) => l.id > seconde.vu!)).toHaveLength(1);
		expect((await suiviDuCentre(base, claire, aujourdhui, { avant: 999 })).vu).toBeNull();
		// La marque de l'arrivée, donnée par l'adresse (filtre, suite) : elle place le repère et rien n'est marqué.
		await base.insert(journal).values([ligne]);
		const vuAvant = (await base.select({ vu: personne.suiviVu }).from(personne).where(eq(personne.id, claire.id)))[0]!.vu!;
		const arrivee = await suiviDuCentre(base, claire, aujourdhui, { vu: vuAvant - 1 });
		expect(arrivee.vu).toBe(vuAvant - 1);
		expect((await base.select({ vu: personne.suiviVu }).from(personne).where(eq(personne.id, claire.id)))[0]!.vu).toBe(vuAvant);
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(1);
		expect((await suiviDuCentre(base, claire, aujourdhui, { sujet: 'agents', vu: 0, avant: 999 })).vu).toBe(0);
		// Sans marque, c'est une arrivée, même filtrée : lue, puis marquée.
		expect((await suiviDuCentre(base, claire, aujourdhui, { sujet: 'reglages' })).vu).toBe(vuAvant);
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(0);
		expect((await suiviDuCentre(base, superAdmin, aujourdhui)).vu).toBeNull();
	});

	it('trois derniers mois seulement, dans la page comme dans la cloche ; le journal garde tout', async () => {
		const { base, claire, remi, alice } = await jeu();
		const ligne = (quand: string) => ({ quand, acteur: `personne:${remi.id}`, action: 'changer_statut', cibleType: 'personne', cibleId: alice.id });
		await base.insert(journal).values([ligne('2026-08-17T23:59'), ligne('2026-08-18'), ligne('2026-11-18T10:00')]);
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(2);
		expect((await suiviDuCentre(base, claire, aujourdhui)).lignes.map((l) => l.quand)).toEqual(['2026-11-18T10:00', '2026-08-18']);
		expect(await base.select().from(journal)).toHaveLength(3);
		// Le 31 mai : trois mois plus tôt, c'est le dernier jour de février.
		await base.insert(journal).values([ligne('2026-02-27'), ligne('2026-02-28')]);
		const quand = (await suiviDuCentre(base, superAdmin, '2026-05-31')).lignes.map((l) => l.quand);
		expect(quand).toContain('2026-02-28');
		expect(quand).not.toContain('2026-02-27');
	});
});

describe('les nouveautés du suivi dans l’en-tête', () => {
	it('les lignes depuis la dernière visite, hors les siennes ; rien pour qui n’est pas chef ; en une seule requête ; remis à zéro par la visite', async () => {
		const { base, claire, remi, alice } = await jeu();
		const ligne = (qui: { id: number }, action = 'changer_statut') => ({ quand: '2026-11-18T10:00', acteur: `personne:${qui.id}`, action, cibleType: 'personne', cibleId: alice.id });
		await base.insert(journal).values([ligne(remi), ligne(remi), ligne(claire), ligne(alice, 'creer_conversation')]);
		const avant = base.requetes;
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(2);
		expect(base.requetes - avant).toBe(1);
		expect((await enTeteDe(base, remi, aujourdhui)).suivi).toBe(1);
		expect((await enTeteDe(base, alice, aujourdhui)).suivi).toBeNull();
		expect((await filDeNotifications(base, claire, '2026-11-18T12:00')).suivi).toBe(2);
		await suiviDuCentre(base, claire, aujourdhui);
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(0);
		await base.insert(journal).values([ligne(remi)]);
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(1);
		// La page suivante ne compte pas pour une visite.
		await suiviDuCentre(base, remi, aujourdhui, { avant: 1 });
		expect((await enTeteDe(base, remi, aujourdhui)).suivi).toBe(1);
	});
	it('lecture bornée : jamais visité, ou visité il y a longtemps, seules les 1 000 dernières lignes du journal comptent', async () => {
		const { base, claire, remi, alice } = await jeu();
		const ligne = (qui: { id: number }) => ({ quand: '2026-11-18T10:00', acteur: `personne:${qui.id}`, action: 'changer_statut', cibleType: 'personne', cibleId: alice.id });
		await base.insert(journal).values([ligne(remi)]);
		const [premiere] = await base.select().from(journal);
		for (let i = 0; i < 20; i++) await base.insert(journal).values(Array.from({ length: 50 }, () => ligne(claire)));
		// 1 001 lignes : celle de Rémi est hors de la fenêtre.
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(0);
		await base.update(personne).set({ suiviVu: premiere!.id - 1 }).where(eq(personne.id, claire.id));
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(0);
		// Dans la fenêtre, la dernière visite fait foi.
		await base.insert(journal).values([ligne(remi), ligne(remi)]);
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(2);
		const [derniere] = await base.select({ id: journal.id }).from(journal).orderBy(desc(journal.id)).limit(1);
		await base.update(personne).set({ suiviVu: derniere!.id - 1 }).where(eq(personne.id, claire.id));
		expect((await enTeteDe(base, claire, aujourdhui)).suivi).toBe(1);
	});
});

describe('les liens du suivi', () => {
	it('une manœuvre retirée (elle n’existe plus) mène au planning à préparer', async () => {
		const { base, claire } = await jeu();
		await base.insert(journal).values([{ quand: '2026-11-18T10:00', acteur: `personne:${claire.id}`, action: 'supprimer_manoeuvre', cibleType: 'planning', cibleId: 42 }]);
		expect((await suiviDuCentre(base, claire, aujourdhui)).lignes[0]!.lien).toBe('/planning/preparer');
	});
});

describe('le suivi : l’appli comme auteur', () => {
	it('le ménage de nuit et le planning ne sont pas un « Ancien agent »', async () => {
		const { base, claire } = await jeu();
		await base.insert(journal).values([
			{ quand: '2026-11-18T03:30', acteur: 'nuit', action: 'effacer_agent', cibleType: 'personne', cibleId: 9999 },
			{ quand: '2026-11-18T08:00', acteur: 'planning', action: 'alerter_sans_chef', cibleType: 'equipe', cibleId: 9999 }
		]);
		expect((await suiviDuCentre(base, claire, aujourdhui)).lignes.map((l) => l.qui)).toEqual(['Planning', 'Ménage de nuit']);
	});
});
