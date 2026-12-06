import { describe, expect, it } from 'vitest';
import { etapes, lireDestinataires, lirePeriodes, lirePour, phrasePeriodes, plage, raccourcis } from './guide.ts';

const t = (debut: string, fin: string, etat: 'libre' | 'prise' | 'passee' | 'occupe' = 'libre') => ({ debut, fin, etat });
// Semaine du vendredi 6 novembre 2026 : nuit du vendredi, 24 h samedi et dimanche, puis les nuits.
const semaine = [
	t('2026-11-06T18:00', '2026-11-07T06:00', 'passee'),
	t('2026-11-07T06:00', '2026-11-08T06:00'),
	t('2026-11-08T06:00', '2026-11-09T06:00'),
	t('2026-11-09T18:00', '2026-11-10T06:00', 'prise'),
	t('2026-11-10T18:00', '2026-11-11T06:00'),
	t('2026-11-11T18:00', '2026-11-12T06:00'),
	t('2026-11-12T18:00', '2026-11-13T06:00')
];

describe('parcours guidé', () => {
	it('la plage dite en heures', () => {
		expect(plage(semaine[0]!)).toBe('18 h – 6 h');
		expect(plage(semaine[1]!)).toBe('24 h');
	});

	it('raccourcis : ce soir si une nuit libre commence aujourd’hui, le week-end, toute la semaine ; jamais une période inactive', () => {
		const r = raccourcis(semaine, '2026-11-10T09:00');
		// Ce soir : une garde de 24 h qui commence ce matin n'est pas « ce soir ».
		expect(raccourcis(semaine, '2026-11-08T01:00').map((x) => x.libelle)).toEqual(['Le week-end', 'Toute la semaine']);
		expect(r.map((x) => [x.libelle, x.periodes.length])).toEqual([
			['Ce soir', 1],
			['Le week-end', 2],
			['Toute la semaine', 5]
		]);
		expect(raccourcis(semaine, '2026-11-09T09:00').map((x) => x.libelle)).toEqual(['Le week-end', 'Toute la semaine']);
		// Une seule période libre : pas de raccourci qui la répète.
		expect(raccourcis([t('2026-11-12T18:00', '2026-11-13T06:00')], '2026-11-01T09:00').map((x) => x.libelle)).toEqual([]);
	});

	it('semaine de 8 périodes (relève le vendredi 25 décembre, férié) : le week-end ne prend pas le vendredi de la relève', () => {
		const noel = [
			t('2026-12-18T18:00', '2026-12-19T06:00'),
			t('2026-12-19T06:00', '2026-12-20T06:00'),
			t('2026-12-20T06:00', '2026-12-21T06:00'),
			t('2026-12-21T18:00', '2026-12-22T06:00'),
			t('2026-12-22T18:00', '2026-12-23T06:00'),
			t('2026-12-23T18:00', '2026-12-24T06:00'),
			t('2026-12-24T18:00', '2026-12-25T06:00'),
			t('2026-12-25T06:00', '2026-12-25T18:00')
		];
		expect(raccourcis(noel, '2026-12-01T09:00').find((r) => r.libelle === 'Le week-end')!.periodes).toHaveLength(3);
		expect(phrasePeriodes([noel[7]!])).toBe('le vendredi 25 décembre, de 6 h à 18 h');
		expect(plage(noel[7]!)).toBe('6 h – 18 h');
	});

	it('la phrase : les nuits avec leurs heures, les gardes de 24 h, les périodes qui se suivent réunies', () => {
		expect(phrasePeriodes([{ debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' }])).toBe('la nuit du lundi 9 novembre (18 h – 6 h)');
		expect(phrasePeriodes([{ debut: '2026-11-07T06:00', fin: '2026-11-08T06:00' }])).toBe('la garde de 24 h du samedi 7 novembre');
		expect(phrasePeriodes([semaine[1]!, semaine[2]!, semaine[5]!])).toBe('du samedi 7 novembre, 6 h au lundi 9 novembre, 6 h et la nuit du mercredi 11 novembre (18 h – 6 h)');
	});

	it('lit les périodes de l’adresse, ignore le reste', () => {
		expect(lirePeriodes(['2026-11-09T18:00|2026-11-10T06:00', 'n’importe quoi', '2026-11-09T18:00|2026-11-10T06:00'])).toEqual([{ debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' }]);
	});

	it('les étapes : trois pour un remplacement, quatre pour un échange', () => {
		expect(etapes('remplacement').map((e) => e.titre)).toEqual(['Quand ?', 'À qui ?', 'Vérifier et envoyer']);
		expect(etapes('echange').map((e) => e.titre)).toEqual(['Ma période', 'Le collègue', 'Sa période', 'Vérifier et envoyer']);
	});
});

describe('à qui', () => {
	const bruno = { id: 2, manque: ['CA1'] };
	const chloe = { id: 3, manque: [] };
	const david = { id: 4, manque: [] };
	const candidats = [chloe, david, bruno];

	it('« tous », un collègue, ou plusieurs cochés ; un collègue qui n’est plus libre est oublié', () => {
		expect(lirePour(['tous'], candidats)).toEqual({ pour: 'tous', choisis: [] });
		expect(lirePour(['2'], candidats)).toEqual({ pour: bruno, choisis: [] });
		expect(lirePour(['2', '9'], candidats)).toEqual({ pour: bruno, choisis: [] });
		expect(lirePour(['2', '3'], candidats)).toEqual({ pour: null, choisis: [chloe, bruno] });
		// Sans JavaScript, « Tout le monde » reste coché à côté des cases : les cases l'emportent.
		expect(lirePour(['tous', '2', '3'], candidats)).toEqual({ pour: null, choisis: [chloe, bruno] });
		expect(lirePour([], candidats)).toEqual({ pour: null, choisis: [] });
		expect(lirePour(['x'], candidats)).toEqual({ pour: null, choisis: [] });
	});

	it('« Cocher ceux qui ont mes aptitudes » ajoute ceux à qui rien ne manque', () => {
		expect(lirePour(['tous'], candidats, true)).toEqual({ pour: null, choisis: [chloe, david] });
		expect(lirePour(['2'], candidats, true)).toEqual({ pour: null, choisis: [chloe, david, bruno] });
		expect(lirePour([], [chloe], true)).toEqual({ pour: chloe, choisis: [] });
	});

	it('l’envoi : des identifiants, tous, ou rien', () => {
		expect(lireDestinataires(['tous'])).toBeNull();
		expect(lireDestinataires(['2', '3', '2'])).toEqual([2, 3]);
		expect(lireDestinataires(['tous', '2'])).toEqual([2]);
		expect(lireDestinataires([])).toBeUndefined();
		expect(lireDestinataires(['x'])).toBeUndefined();
	});
});
