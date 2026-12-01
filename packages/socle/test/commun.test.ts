import { describe, expect, it } from 'vitest';
import { texte } from '../src/commun.ts';

describe('texte des murs et de la messagerie', () => {
	it('un retour à la ligne envoyé en CR LF (ou CR) compte pour un, comme le compteur de l’écran', () => {
		expect(texte(`${'a'.repeat(1999)}\r\n`.repeat(2).trim(), 'Commentaire', 3999)).toBe(`${'a'.repeat(1999)}\n${'a'.repeat(1999)}`);
		expect(texte(`${'a'.repeat(1000)}\r${'a'.repeat(999)}`, 'Commentaire', 2000)).toBe(`${'a'.repeat(1000)}\n${'a'.repeat(999)}`);
		expect(() => texte('a'.repeat(2001), 'Commentaire', 2000)).toThrow('Commentaire trop long');
	});
});
