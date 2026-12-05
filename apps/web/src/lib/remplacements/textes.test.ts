import { describe, expect, it } from 'vitest';
import type { VueDemande } from '@gyro-caserne/socle';
import { frise, majuscule, pastilleRemplacements, sousRemplacements, suite } from './textes.ts';

const bruno = { id: 2, prenom: 'Bruno', nom: 'Test' };
const v = (o: Partial<VueDemande>) => ({ genre: 'remplacement', etat: 'attente', cible: null, remplacant: null, manque: [], gestes: { ouvrir: false }, ...o }) as VueDemande;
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
});
