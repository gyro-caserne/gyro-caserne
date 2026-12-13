import { afterEach, describe, expect, it, vi } from 'vitest';
import { detailsPdf, TAILLE_PDF_MAX, trierFichiers } from './fichiers.ts';
import { lirePdf } from './lire-pdf.ts';

const fichier = (nom: string, type: string, taille = 10) => new File([new Uint8Array(taille)], nom, { type });

describe('les fichiers choisis dans « Publier »', () => {
	it('sépare les photos et le PDF, reconnu à son type ou à son extension', () => {
		const photo = fichier('a.jpg', 'image/jpeg');
		const note = fichier('Note.PDF', '');
		expect(trierFichiers([photo, note])).toEqual({ photos: [photo], pdf: note, erreur: null });
		expect(trierFichiers([photo])).toEqual({ photos: [photo], pdf: null, erreur: null });
	});

	it('refuse Word, un second PDF et un PDF de plus de 1 Mo, avec les messages de la spec', () => {
		expect(trierFichiers([fichier('note.docx', '')]).erreur).toBe('Enregistrez-le d’abord en PDF.');
		expect(trierFichiers([fichier('note', 'application/msword')]).erreur).toBe('Enregistrez-le d’abord en PDF.');
		expect(trierFichiers([fichier('a.pdf', 'application/pdf'), fichier('b.pdf', 'application/pdf')]).erreur).toBe('Un seul PDF par publication.');
		expect(trierFichiers([fichier('a.pdf', 'application/pdf', TAILLE_PDF_MAX + 1)]).erreur).toBe('Ce PDF dépasse 1 Mo.');
		expect(trierFichiers([fichier('a.pdf', 'application/pdf', TAILLE_PDF_MAX)]).erreur).toBeNull();
	});
});

describe('detailsPdf', () => {
	it('pages et poids en Ko, le poids seul sans pages', () => {
		expect(detailsPdf({ pages: 1, taille: 245_000 })).toBe('1 page, 239 Ko');
		expect(detailsPdf({ pages: 12, taille: 1_000_000 })).toBe('12 pages, 977 Ko');
		expect(detailsPdf({ pages: null, taille: 10 })).toBe('1 Ko');
	});
});

describe('lirePdf', () => {
	afterEach(() => vi.doUnmock('pdfjs-dist'));

	it('PDF illisible ou protégé : ni pages ni aperçu, sans erreur', async () => {
		vi.doMock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.reject(new Error('Mot de passe')) }) }));
		expect(await lirePdf(fichier('a.pdf', 'application/pdf'))).toEqual({ pages: null, apercu: null });
	});

	it('page 1 impossible à dessiner : le nombre de pages reste, sans aperçu ; le document est fermé', async () => {
		const destroy = vi.fn(async () => {});
		vi.doMock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 6, getPage: () => Promise.reject(new Error('rendu')), destroy }) }) }));
		expect(await lirePdf(fichier('a.pdf', 'application/pdf'))).toEqual({ pages: 6, apercu: null });
		expect(destroy).toHaveBeenCalledOnce();
	});
});
