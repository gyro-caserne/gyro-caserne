import { describe, expect, it } from 'vitest';
import { texteSuivi } from './modification.ts';

describe('le texte à modifier d’une publication', () => {
	it('suit la publication relue tant qu’on n’a rien tapé', () => {
		expect(texteSuivi('Manœuvre samedi', 'Manœuvre samedi', 'Manœuvre dimanche')).toBe('Manœuvre dimanche');
	});

	it('une saisie en cours est gardée', () => {
		expect(texteSuivi('Manœuvre samedi à 9 h', 'Manœuvre samedi', 'Manœuvre dimanche')).toBe('Manœuvre samedi à 9 h');
	});
});
