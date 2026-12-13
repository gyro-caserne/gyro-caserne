import { describe, expect, it } from 'vitest';
import type { VueDemande } from '@gyro-caserne/socle';
import { frise, majuscule, noms, pastilleRemplacements, phrasesChoisis, sousRemplacements, suite, titreDemande } from './textes.ts';

const bruno = { id: 2, prenom: 'Bruno', nom: 'Test' };
const v = (o: Partial<VueDemande>) => ({ genre: 'remplacement', etat: 'attente', cible: null, choisis: [], remplacant: null, manque: [], gestes: { ouvrir: false }, ...o }) as VueDemande;
const lire = (d: VueDemande) => frise(d).map((p) => `${p.libelle} (${p.etat})`);

describe('textes des remplacements', () => {
	it('majuscule', () => expect(majuscule('nuit du lundi')).toBe('Nuit du lundi'));

	it('frise : en attente, acceptée, validée par le chef si besoin, conclue', () => {
		expect(lire(v({}))).toEqual(['Envoyée (fait)', 'En attente d’un collègue (en-cours)', 'Conclue (a-venir)']);
		expect(lire(v({ cible: bruno }))).toEqual(['Envoyée (fait)', 'En attente de Bruno Test (en-cours)', 'Conclue (a-venir)']);
		expect(lire(v({ etat: 'a_valider', remplacant: bruno, manque: ['CA1'] }))).toEqual(['Envoyée (fait)', 'Acceptée par Bruno Test (fait)', 'À valider par le chef (en-cours)', 'Conclue (a-venir)']);
		expect(lire(v({ etat: 'conclue', remplacant: bruno, manque: ['CA1'] }))).toEqual(['Envoyée (fait)', 'Acceptée par Bruno Test (fait)', 'Validée par le chef (fait)', 'Conclue (fait)']);
		expect(lire(v({ etat: 'conclue', remplacant: bruno }))).toEqual(['Envoyée (fait)', 'Acceptée par Bruno Test (fait)', 'Conclue (fait)']);
	});

	it('frise : refusée, annulée, expirée s’arrêtent là', () => {
		expect(lire(v({ etat: 'refusee', cible: bruno }))).toEqual(['Envoyée (fait)', 'Refusée par Bruno Test (arret)']);
		expect(lire(v({ etat: 'refusee', cible: bruno, gestes: { ouvrir: true } as VueDemande['gestes'] }))).toEqual(['Envoyée (fait)', 'Refusée par Bruno Test. Vous pouvez l’ouvrir à tous (en-cours)']);
		expect(lire(v({ etat: 'annulee' }))).toEqual(['Envoyée (fait)', 'Annulée (arret)']);
		expect(lire(v({ etat: 'expiree', genre: 'echange', cible: bruno }))).toEqual(['Proposée (fait)', 'Expirée (arret)']);
	});

	it('remplacement court : conclu sans validation du chef, même s’il manque une aptitude ; refusé après coup, le motif le dit', () => {
		expect(lire(v({ court: true, etat: 'conclue', remplacant: bruno, manque: ['CA1'] }))).toEqual(['Envoyée (fait)', 'Acceptée par Bruno Test (fait)', 'Conclue (fait)']);
		expect(lire(v({ court: true, etat: 'annulee', remplacant: bruno, motif: 'Refusé par le chef de garde' }))).toEqual(['Envoyée (fait)', 'Acceptée par Bruno Test (fait)', 'Refusé par le chef de garde (arret)']);
		expect(suite(v({ court: true, etat: 'conclue', remplacant: bruno, manque: ['CA1'], gestes: { refuserApresCoup: true } as VueDemande['gestes'] }))).toBe('Il manque CA1 au remplaçant. Le chef de garde peut refuser jusqu’au début.');
		expect(suite(v({ court: true, etat: 'conclue', remplacant: bruno, manque: ['CA1'], gestes: { refuserApresCoup: false } as VueDemande['gestes'] }))).toBeNull();
	});
});

describe('plusieurs collègues cochés', () => {
	const chloe = { id: 3, prenom: 'Chloé', nom: 'Petit' };
	const marc = { id: 4, prenom: 'Marc', nom: 'Roux' };
	it('les noms, la phrase récapitulative, avec ou sans aptitude manquante', () => {
		expect(noms([bruno])).toBe('Bruno Test');
		expect(noms([bruno, chloe, marc])).toBe('Bruno Test, Chloé Petit et Marc Roux');
		expect(phrasesChoisis([{ ...chloe, manque: [] }, { ...bruno, manque: [] }], 'la nuit du lundi 9 novembre')).toEqual([
			'Vous demandez à 2 collègues de vous remplacer la nuit du lundi 9 novembre.',
			'Chloé Petit et Bruno Test. Le premier qui accepte vous remplace.',
			'Votre chef de garde sera informé dès qu’un collègue accepte.'
		]);
		expect(phrasesChoisis([{ ...chloe, manque: [] }, { ...bruno, manque: ['CA1'] }], 'ce soir')[2]).toBe('Il manque une de vos aptitudes contrôlées à Bruno Test. Si l’un d’eux accepte, votre chef de garde devra valider.');
		expect(phrasesChoisis([{ ...chloe, manque: [] }, { ...bruno, manque: ['CA1'] }], 'ce soir', true)[2]).toBe('Il manque une de vos aptitudes contrôlées à Bruno Test. Si l’un d’eux accepte, votre chef de garde est prévenu et peut refuser jusqu’au début.');
	});

	it('un seul coché : la phrase d’un collègue précis', () => {
		expect(phrasesChoisis([{ ...bruno, manque: ['CA1'] }], 'ce soir', true)).toEqual(['Vous demandez à Bruno Test de vous remplacer ce soir.', 'Bruno doit accepter.', 'Il lui manque CA1. Votre chef de garde est prévenu et peut refuser jusqu’au début.']);
		expect(phrasesChoisis([{ ...chloe, manque: [] }], 'ce soir')[2]).toBe('Votre chef de garde sera informé quand il aura accepté.');
	});

	it('le titre pour le demandeur, la frise d’un refus de tous les cochés', () => {
		expect(titreDemande(v({ moi: 'demandeur', choisis: [bruno, chloe] }))).toBe('Demandé à 2 collègues');
		expect(lire(v({ etat: 'refusee', choisis: [bruno, chloe], gestes: { ouvrir: true } as VueDemande['gestes'] }))).toEqual(['Envoyée (fait)', 'Refusée par les collègues choisis. Vous pouvez l’ouvrir à tous (en-cours)']);
	});
});

describe('l’entrée « Remplacements » (Moi, Planning)', () => {
	it('ce qui attend l’agent, sinon ce qu’on y fait ; la pastille du Planning en deux mots', () => {
		expect(sousRemplacements({ aRepondre: 3, aValider: 0 })).toBe('3 demandes à vous répondre');
		expect(sousRemplacements({ aRepondre: 1, aValider: 0 })).toBe('1 demande à vous répondre');
		expect(sousRemplacements({ aRepondre: 0, aValider: 1 })).toBe('1 à valider');
		expect(sousRemplacements({ aRepondre: 2, aValider: 3 })).toBe('2 demandes à vous répondre, 3 à valider');
		expect(sousRemplacements({ aRepondre: 0, aValider: 0 })).toBe('Demander, répondre, suivre');
		expect(pastilleRemplacements({ aRepondre: 2, aValider: 3 })).toBe('5 à traiter');
		expect(pastilleRemplacements({ aRepondre: 0, aValider: 0 })).toBeNull();
	});

	it('demande au chef : son titre, ce qui reste à faire et sa frise, sans remplaçant', () => {
		const alice = { id: 1, prenom: 'Alice', nom: 'Test' };
		const partir = (o: Partial<VueDemande>) => v({ auChef: 'partir', etat: 'a_valider', demandeur: alice, moi: 'demandeur', ...o });
		expect(titreDemande(partir({}))).toBe('Partir sans remplaçant');
		expect(titreDemande(partir({ moi: 'valideur' }))).toBe('Alice Test part sans remplaçant');
		expect(titreDemande(partir({ auChef: 'quitter', genre: 'manoeuvre', moi: 'valideur' }))).toBe('Alice Test demande à quitter une manœuvre');
		expect(titreDemande(partir({ auChef: 'rejoindre', genre: 'manoeuvre' }))).toBe('Rejoindre une manœuvre');
		expect(suite(partir({}))).toBe('Un chef doit répondre. Jusque-là, vous restez prévu.');
		expect(suite(partir({ auChef: 'quitter', genre: 'manoeuvre' }))).toBe('Un chef doit répondre. Jusque-là, vous restez convoqué.');
		expect(suite(partir({ moi: 'valideur' }))).toBe('Le premier chef qui répond tranche.');
		expect(lire(partir({}))).toEqual(['Envoyée (fait)', 'En attente d’un chef (en-cours)', 'Acceptée (a-venir)']);
		expect(lire(partir({ etat: 'conclue' }))).toEqual(['Envoyée (fait)', 'Acceptée (fait)']);
		expect(lire(partir({ etat: 'refusee' }))).toEqual(['Envoyée (fait)', 'Refusée par le chef (arret)']);
		expect(lire(partir({ etat: 'annulee' }))).toEqual(['Envoyée (fait)', 'Annulée (arret)']);
		expect(lire(partir({ etat: 'expiree' }))).toEqual(['Envoyée (fait)', 'Expirée sans réponse (arret)']);
		expect(lire(partir({ etat: 'annulee', motif: 'Revenu finalement' }))).toEqual(['Envoyée (fait)', 'Acceptée (fait)', 'Revenu finalement (fait)']);
		expect(lire(partir({ etat: 'conclue', motif: 'Revenu finalement' }))).toEqual(['Envoyée (fait)', 'Acceptée (fait)', 'Revenu finalement (fait)']);
	});
});
