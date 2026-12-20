import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copieEnMemoire, detailsPdf, TAILLE_PDF_MAX, trierFichiers } from './fichiers.ts';
import { lirePdf } from './lire-pdf.ts';
import { lirePdfSansEchec } from './apercu-pdf.ts';

const fichier = (nom: string, type: string, taille = 10) => new File([new Uint8Array(taille)], nom, { type });

describe('les fichiers choisis dans « Publier »', () => {
	it('le PDF part en copie lue en mémoire, jamais le fichier du téléphone lui-même (Safari le tronque via le service worker)', async () => {
		const pdf = new File([new Uint8Array([37, 80, 68, 70, 45, 49])], 'note.pdf', { type: 'application/pdf' });
		const copie = await copieEnMemoire(pdf);
		expect(copie).not.toBe(pdf);
		expect(copie.type).toBe('application/pdf');
		expect([...new Uint8Array(await copie.arrayBuffer())]).toEqual([37, 80, 68, 70, 45, 49]);
	});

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
		vi.doMock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.reject(new Error('Mot de passe')), destroy: async () => {} }) }));
		expect(await lirePdf(fichier('a.pdf', 'application/pdf'))).toEqual({ pages: null, apercu: null });
	});

	it('page 1 impossible à dessiner : le nombre de pages reste, sans aperçu ; le document est fermé', async () => {
		const destroy = vi.fn(async () => {});
		vi.doMock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 6, getPage: () => Promise.reject(new Error('rendu')) }), destroy }) }));
		expect(await lirePdf(fichier('a.pdf', 'application/pdf'))).toEqual({ pages: 6, apercu: null });
		expect(destroy).toHaveBeenCalledOnce();
	});

	it('pdf.js ne répond pas : au bout de 15 s, ni pages ni aperçu, et la lecture est arrêtée', async () => {
		vi.useFakeTimers();
		try {
			const destroy = vi.fn(async () => {});
			const getDocument = vi.fn(() => ({ promise: new Promise(() => {}), destroy }));
			vi.doMock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument }));
			const lu = lirePdf(fichier('a.pdf', 'application/pdf'));
			await vi.waitFor(() => expect(getDocument).toHaveBeenCalled());
			await vi.advanceTimersByTimeAsync(15_000);
			expect(await lu).toEqual({ pages: null, apercu: null });
			expect(destroy).toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('lirePdfSansEchec', () => {
	it('pdf.js introuvable : le PDF part sans aperçu, sans erreur', async () => {
		expect(await lirePdfSansEchec(fichier('a.pdf', 'application/pdf'), () => Promise.reject(new Error('Chargement impossible')))).toEqual({ pages: null, apercu: null });
	});
});

describe('pdf.js hors du paquet des pages', () => {
	const fichiers = (dossier: string): string[] =>
		readdirSync(dossier, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiers(join(dossier, e.name)) : /\.(ts|svelte)$/.test(e.name) && !e.name.endsWith('.test.ts') ? [join(dossier, e.name)] : []));
	const source = fichiers(fileURLToPath(new URL('../..', import.meta.url))).map((f) => ({ f: f.replaceAll('\\', '/'), texte: readFileSync(f, 'utf8') }));

	it('seul pdfjs.ts charge pdfjs-dist, par import() ; lire-pdf.ts n’est importé que par import()', () => {
		// Les types seuls (`import type`) ne pèsent rien dans le paquet.
		const sansTypes = (t: string) => t.replace(/^import type [^;]*;$/gm, '');
		expect(source.filter((x) => sansTypes(x.texte).includes('pdfjs-dist')).map((x) => x.f.split('/src/')[1])).toEqual(['lib/murs/pdfjs.ts']);
		const chargeur = source.find((x) => x.f.endsWith('/lib/murs/pdfjs.ts'))!.texte;
		expect(chargeur).toMatch(/import\('pdfjs-dist'\)/);
		expect(chargeur).not.toMatch(/^\s*import\s[^(]*pdfjs-dist/m);
		const lecteurs = source.filter((x) => /lire-pdf(\.ts)?['"]/.test(x.texte));
		expect(lecteurs.map((x) => x.f.split('/src/')[1])).toEqual(['lib/murs/apercu-pdf.ts']);
		expect(lecteurs.every((x) => !/^\s*import\s[^(]*lire-pdf/m.test(x.texte))).toBe(true);
	});
});

