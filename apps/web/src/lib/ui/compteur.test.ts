import { describe, expect, it } from 'vitest';
import { compteur } from './compteur.ts';

describe('compteur de caractères', () => {
	it('rien sous 80 % de la limite, puis « 480 sur 500 »', () => {
		expect(compteur(0, 500)).toEqual({ texte: '', annonce: '' });
		expect(compteur(399, 500)).toEqual({ texte: '', annonce: '' });
		expect(compteur(400, 500).texte).toBe('400 sur 500');
		expect(compteur(480, 500).texte).toBe('480 sur 500');
		expect(compteur(500, 500).texte).toBe('500 sur 500');
	});

	it('les milliers avec une espace, comme ailleurs', () => {
		expect(compteur(980, 1000).texte).toBe('980 sur 1 000');
	});

	it('l’annonce ne change qu’aux paliers (80 %, 90 %, la limite), jamais à chaque frappe', () => {
		expect(compteur(400, 500).annonce).toBe('Il reste 100 caractères.');
		expect(compteur(449, 500).annonce).toBe('Il reste 100 caractères.');
		expect(compteur(450, 500).annonce).toBe('Il reste 50 caractères.');
		expect(compteur(499, 500).annonce).toBe('Il reste 50 caractères.');
		expect(compteur(500, 500).annonce).toBe('Limite de 500 caractères atteinte.');
		expect(compteur(3200, 4000).annonce).toBe('Il reste 800 caractères.');
	});
});
