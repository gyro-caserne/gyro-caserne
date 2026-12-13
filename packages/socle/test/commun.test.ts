import { describe, expect, it } from 'vitest';
import { exigerPdf, TAILLE_PDF_MAX, TAILLE_PHOTO_MAX, texte } from '../src/commun.ts';

describe('texte des murs et de la messagerie', () => {
	it('un retour à la ligne envoyé en CR LF (ou CR) compte pour un, comme le compteur de l’écran', () => {
		expect(texte(`${'a'.repeat(1999)}\r\n`.repeat(2).trim(), 'Commentaire', 3999)).toBe(`${'a'.repeat(1999)}\n${'a'.repeat(1999)}`);
		expect(texte(`${'a'.repeat(1000)}\r${'a'.repeat(999)}`, 'Commentaire', 2000)).toBe(`${'a'.repeat(1000)}\n${'a'.repeat(999)}`);
		expect(() => texte('a'.repeat(2001), 'Commentaire', 2000)).toThrow('Commentaire trop long');
	});
});

describe('PDF d’une publication', () => {
	const pdf = (taille = 1000) => {
		const octets = new Uint8Array(taille);
		octets.set(new TextEncoder().encode('%PDF-1.7\n'));
		return octets;
	};
	const jpeg = () => ({ type: 'image/jpeg', donnees: new Uint8Array([0xff, 0xd8, 0xff, 0, 0]) });

	it('garde le nom sans chemin ni extension, les pages et l’aperçu', () => {
		expect(exigerPdf({ nom: 'C:\\Documents\\Note de service.PDF', donnees: pdf(), pages: 3, apercu: jpeg() })).toEqual({ nom: 'Note de service', donnees: pdf(), pages: 3, apercu: jpeg() });
		expect(exigerPdf({ nom: '  ', donnees: pdf() })).toEqual({ nom: 'Document', donnees: pdf(), pages: null, apercu: null });
		expect(exigerPdf({ nom: `a\u0000b${'c'.repeat(300)}.pdf`, donnees: pdf() })!.nom).toBe(`ab${'c'.repeat(118)}`);
		expect(exigerPdf(undefined)).toBeNull();
		// Un caractère invisible qui retourne le sens d'écriture ferait lire « exe.pdf » à l'écran.
		expect(exigerPdf({ nom: 'Note\u202Efdp.exe', donnees: pdf() })!.nom).toBe('Notefdp.exe');
	});

	it('vérifie la signature %PDF-, pas le nom', () => {
		const word = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
		expect(() => exigerPdf({ nom: 'note.pdf', donnees: word })).toThrow('PDF seulement');
		expect(() => exigerPdf({ nom: 'note.pdf', donnees: 'texte' as never })).toThrow('PDF seulement');
	});

	it('refuse au-delà de 1 Mo (temps de calcul de l’envoi mesuré ; une ligne D1 tient 2 Mo)', () => {
		expect(TAILLE_PDF_MAX).toBe(1_000_000);
		expect(exigerPdf({ nom: 'a', donnees: pdf(TAILLE_PDF_MAX) })!.donnees.length).toBe(TAILLE_PDF_MAX);
		expect(() => exigerPdf({ nom: 'a', donnees: pdf(TAILLE_PDF_MAX + 1) })).toThrow('PDF trop lourd');
	});

	it('un seul PDF, un nombre de pages et un aperçu valides', () => {
		expect(() => exigerPdf([{ nom: 'a', donnees: pdf() }] as never)).toThrow('Un seul PDF');
		for (const pages of [0, -1, 1.5, 100_001, '3']) expect(() => exigerPdf({ nom: 'a', donnees: pdf(), pages: pages as never })).toThrow('PDF invalide');
		expect(() => exigerPdf({ nom: 'a', donnees: pdf(), apercu: { type: 'application/pdf', donnees: pdf() } })).toThrow('Photo JPEG ou WebP seulement');
		expect(() => exigerPdf({ nom: 'a', donnees: pdf(), apercu: { type: 'image/jpeg', donnees: Uint8Array.from({ length: TAILLE_PHOTO_MAX + 1 }, (_, i) => [0xff, 0xd8, 0xff][i] ?? 0) } })).toThrow('Photo trop lourde');
	});
});
