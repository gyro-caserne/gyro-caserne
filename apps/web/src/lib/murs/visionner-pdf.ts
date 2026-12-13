import { chargerPdfjs } from './pdfjs.ts';

type Taille = { largeur: number; hauteur: number };

// Au-delà, un téléphone peut manquer de mémoire : 4 millions de pixels par page (16 Mo le temps du dessin), 4096 de côté.
export const PIXELS_MAX = 4_000_000;
const COTE_MAX = 4096;
// Deux fois plus fine que l'écran : agrandie à deux doigts, la page reste lisible.
const FINESSE = 2;

// L'échelle du dessin d'une page (taille en points PDF) pour qu'elle tienne dans le cadre, en pixels réels de l'écran.
export function echelleDeRendu(page: Taille, cadre: Taille, ratio: number): number {
	const tenir = Math.min(cadre.largeur / page.largeur, cadre.hauteur / page.hauteur);
	const voulue = tenir * Math.max(1, ratio || 1) * FINESSE;
	const plafond = Math.min(Math.sqrt(PIXELS_MAX / (page.largeur * page.hauteur)), COTE_MAX / Math.max(page.largeur, page.hauteur));
	return Math.min(voulue > 0 ? voulue : 1, plafond);
}

// Les pages dessinées en mémoire : celle vue, puis ses voisines, dans l'ordre où les dessiner.
export function pagesAGarder(courante: number, total: number): number[] {
	return [courante, courante + 1, courante - 1].filter((i) => i >= 0 && i < total);
}

export type DocumentPdf = {
	total: number;
	// Une page (à partir de 0) en image JPEG, à la taille du cadre.
	dessiner(index: number, cadre: Taille, ratio: number): Promise<Blob>;
	// Ferme le document et arrête le worker de pdf.js.
	fermer(): Promise<void>;
};

// Ouvre un PDF dans le navigateur. Échoue si pdf.js ne se charge pas ou si le PDF est illisible ou protégé.
export async function ouvrirPdf(octets: Uint8Array): Promise<DocumentPdf> {
	const pdfjs = await chargerPdfjs();
	const tache = pdfjs.getDocument({ data: octets });
	let document_;
	try {
		document_ = await tache.promise;
	} catch (erreur) {
		await tache.destroy();
		throw erreur;
	}
	const pdf = document_;
	return {
		total: pdf.numPages,
		async dessiner(index, cadre, ratio) {
			const page = await pdf.getPage(index + 1);
			const taille = page.getViewport({ scale: 1 });
			const viewport = page.getViewport({ scale: echelleDeRendu({ largeur: taille.width, hauteur: taille.height }, cadre, ratio) });
			const toile = document.createElement('canvas');
			toile.width = Math.round(viewport.width);
			toile.height = Math.round(viewport.height);
			try {
				await page.render({ canvas: toile, viewport }).promise;
				const image = await new Promise<Blob | null>((r) => toile.toBlob(r, 'image/jpeg', 0.9));
				if (!image) throw new Error('Page illisible');
				return image;
			} finally {
				// La toile rendue tout de suite : seule l'image compressée reste.
				toile.width = toile.height = 0;
				page.cleanup();
			}
		},
		fermer: () => tache.destroy()
	};
}
