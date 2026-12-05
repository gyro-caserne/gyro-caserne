import { describe, expect, it } from 'vitest';
import { inserer, mentionsGardees, pourSaisie, rechercheEnCours, suggestions } from './mentions.ts';

const personnes = [
	{ id: 1, prenom: 'Julie', nom: 'Martin' },
	{ id: 2, prenom: 'Jules', nom: 'Petit' },
	{ id: 3, prenom: 'Élodie', nom: 'Jumel' },
	{ id: 4, prenom: 'Marc', nom: 'Le Goff' }
];

describe('mentions à la saisie', () => {
	it('rechercheEnCours : le « @… » juste avant le curseur, un ou deux mots ; pas dans une adresse e-mail', () => {
		expect(rechercheEnCours('Merci @Ju', 9)).toEqual({ debut: 6, mots: 'Ju' });
		expect(rechercheEnCours('@', 1)).toEqual({ debut: 0, mots: '' });
		expect(rechercheEnCours('Merci @Julie Ma et', 15)).toEqual({ debut: 6, mots: 'Julie Ma' });
		expect(rechercheEnCours('Merci @Julie Martin et', 22)).toBeNull();
		expect(rechercheEnCours('julie@exemple', 13)).toBeNull();
		expect(rechercheEnCours('Merci', 5)).toBeNull();
		expect(rechercheEnCours('(@ju', 4)).toEqual({ debut: 1, mots: 'ju' });
	});

	it('suggestions : par prénom et nom, sans accent ni majuscule, chaque mot au début d’un mot ; @tous d’abord pour qui y a droit ; 6 au plus', () => {
		expect(suggestions(personnes, false, 'ju').map((s) => s.id)).toEqual([1, 2, 3]);
		expect(suggestions(personnes, false, 'jul mar').map((s) => s.id)).toEqual([1]);
		expect(suggestions(personnes, false, 'elo').map((s) => s.nom)).toEqual(['Élodie Jumel']);
		expect(suggestions(personnes, false, 'goff').map((s) => s.id)).toEqual([4]);
		expect(suggestions(personnes, false, 'tin')).toEqual([]);
		expect(suggestions(personnes, true, 't').map((s) => s.id)).toEqual(['tous']);
		expect(suggestions(personnes, true, '').map((s) => s.id)).toEqual(['tous', 1, 2, 3, 4]);
		expect(suggestions(personnes, false, 'tous')).toEqual([]);
		const beaucoup = Array.from({ length: 20 }, (_, i) => ({ id: i + 10, prenom: `Agent${i}`, nom: 'Test' }));
		expect(suggestions(beaucoup, false, '')).toHaveLength(6);
	});

	it('inserer : remplace la recherche par « @Prénom Nom » et une espace (sauf s’il y en a déjà une), le curseur après', () => {
		expect(inserer('Merci @Ju et', 6, 9, 'Julie Martin')).toEqual({ texte: 'Merci @Julie Martin et', curseur: 20 });
		expect(inserer('@', 0, 1, 'tous')).toEqual({ texte: '@tous ', curseur: 6 });
	});

	it('mentionsGardees : seulement celles encore écrites, une fois chacune', () => {
		const choisies = [
			{ id: 1, nom: 'Julie Martin' },
			{ id: 2, nom: 'Jules Petit' },
			{ id: 1, nom: 'Julie Martin' }
		];
		expect(mentionsGardees('Merci @Julie Martin', choisies)).toEqual([{ id: 1, nom: 'Julie Martin' }]);
	});

	it('pourSaisie : le texte enregistré, à modifier, avec ses mentions', () => {
		expect(pourSaisie('Merci @[Julie Martin](1) et @[tous](tous)')).toEqual({
			texte: 'Merci @Julie Martin et @tous',
			choisies: [
				{ id: 1, nom: 'Julie Martin' },
				{ id: 'tous', nom: 'tous' }
			]
		});
	});
});
