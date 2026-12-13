import { describe, expect, it } from 'vitest';
import { periodesDeLaSemaine, feries } from '@gyro-caserne/socle';
import centre from '$centre';
import { bornesAstreinte, phraseAstreinte, remplacantsCourts } from './astreinte.ts';

const f = new Set(feries(2026).map((x) => x.date));
const semaine = (debut: string) => {
	const periodes = periodesDeLaSemaine(debut, centre.astreinte, f);
	return { debut: periodes[0]!.debut, fin: periodes.at(-1)!.fin, periodes };
};
const equipe = { id: 3, nom: 'Équipe 3', couleur: '#1565c0' };
const a = (debut: string, autres = {}) => ({ ...semaine(debut), equipe, enCours: false, mienne: true, ...autres });

describe('phrase de la carte astreinte', () => {
	it('à venir : le compte à rebours et les dates courtes', () => {
		const p = phraseAstreinte(a('2026-11-20'), '2026-11-01T10:00');
		expect(p).toMatchObject({ titre: 'Votre équipe est d’astreinte dans 19 jours', quand: 'du ven. 20 nov. 18 h au ven. 27 nov. 6 h', jours: 19, plage: null });
	});

	it('demain, ce soir', () => {
		expect(phraseAstreinte(a('2026-11-20'), '2026-11-19T10:00').titre).toBe('Votre équipe est d’astreinte demain à 18 h');
		expect(phraseAstreinte(a('2026-11-20'), '2026-11-20T10:00').titre).toBe('Vous êtes d’astreinte ce soir à 18 h');
	});

	it('en cours, hors plage : jusqu’à la fin et la prochaine plage', () => {
		const p = phraseAstreinte(a('2026-11-20', { enCours: true }), '2026-11-24T14:00');
		expect(p.titre).toBe('Vous êtes d’astreinte jusqu’à vendredi 6 h');
		expect(p.plage).toBe('Prochaine plage : ce soir 18 h – 6 h');
	});

	it('en cours, dans une plage : jusqu’à quand', () => {
		expect(phraseAstreinte(a('2026-11-20', { enCours: true }), '2026-11-24T22:00').plage).toBe('En ce moment, jusqu’à demain 6 h');
		expect(phraseAstreinte(a('2026-11-20', { enCours: true }), '2026-11-21T10:00').plage).toBe('En ce moment, jusqu’à lundi 6 h');
	});

	it('sans équipe : l’équipe de la semaine', () => {
		expect(phraseAstreinte(a('2026-11-20', { enCours: true, mienne: false }), '2026-11-24T14:00').titre).toBe('Cette semaine : Équipe 3 d’astreinte');
	});
});

describe('bornes de la plaque d’astreinte', () => {
	it('le début et la fin, courts, avec l’heure de la relève du centre', () => {
		expect(bornesAstreinte(a('2026-11-20'))).toEqual({ debut: 'ven. 20 nov. 18 h', fin: 'ven. 27 nov. 6 h' });
		expect(bornesAstreinte(a('2026-10-30'))).toEqual({ debut: 'ven. 30 oct. 18 h', fin: 'ven. 6 nov. 6 h' });
	});
});

describe('remplacements courts sur la plaque', () => {
	const a = { debut: '2026-11-06T18:00', fin: '2026-11-13T06:00' };
	const r = (debut: string, fin: string, moi: 'cede' | 'prend' | null = 'cede') => ({ debut, fin, titulaire: 'Alice Martin', remplacant: 'Marc Petit', moi });
	it('mes plages courtes cédées, à venir ou en cours, dans cette astreinte : « Marc Petit de 20 h à 22 h », le jour s’il n’est pas aujourd’hui', () => {
		const liste = [
			r('2026-11-09T20:00', '2026-11-09T22:00'),
			r('2026-11-10T22:00', '2026-11-11T00:00'),
			// Passée, une nuit entière, une prise à un autre, hors de la semaine : non.
			r('2026-11-09T12:00', '2026-11-09T14:00'),
			r('2026-11-11T18:00', '2026-11-12T06:00'),
			r('2026-11-12T20:00', '2026-11-12T22:00', 'prend'),
			r('2026-11-20T20:00', '2026-11-20T22:00')
		];
		expect(remplacantsCourts(a, liste, '2026-11-09T19:10')).toEqual(['Remplacé par Marc Petit de 20 h à 22 h', 'Remplacé par Marc Petit mardi 10 novembre, de 22 h à minuit']);
		expect(remplacantsCourts(a, [], '2026-11-09T19:10')).toEqual([]);
	});
	it('un créneau cédé s’y voit quelle que soit sa durée, dit par ses heures ; une garde entière toujours pas', () => {
		const creneau = { ...r('2026-11-10T21:00', '2026-11-11T07:00'), creneau: true };
		const garde = r('2026-11-10T18:00', '2026-11-11T06:00');
		expect(remplacantsCourts(a, [creneau, garde], '2026-11-09T19:10')).toEqual(['Remplacé par Marc Petit du mardi 10 novembre, 21 h au mercredi 11 novembre, 7 h']);
		expect(remplacantsCourts(a, [creneau, garde], '2026-11-10T19:10')).toEqual(['Remplacé par Marc Petit de 21 h à 7 h']);
	});
	it('après minuit, la dernière nuit : la veille au soir avec son jour, puis l’heure seule', () => {
		const apresMinuit = [r('2026-11-13T00:15', '2026-11-13T02:15')];
		expect(remplacantsCourts(a, apresMinuit, '2026-11-12T23:30')).toEqual(['Remplacé par Marc Petit vendredi 13 novembre, de 0 h 15 à 2 h 15']);
		expect(remplacantsCourts(a, apresMinuit, '2026-11-13T00:02')).toEqual(['Remplacé par Marc Petit de 0 h 15 à 2 h 15']);
	});

	it('parti sans remplaçant, accordé par un chef : « Indisponible » (épicène), même sur une garde entière, sans le motif', () => {
		const a = { debut: '2026-11-06T18:00', fin: '2026-11-13T18:00' };
		const nuit = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00', remplacant: '', moi: 'cede' as const, absent: true };
		expect(remplacantsCourts(a, [nuit], '2026-11-08T10:00')).toEqual(['Indisponible nuit du lundi 9 novembre']);
		expect(remplacantsCourts(a, [nuit], '2026-11-09T19:10')).toEqual(['Indisponible de 18 h à 6 h']);
	});
});
