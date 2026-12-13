import { reduirePhoto } from './reduire-photo.ts';

const RIEN = { pages: null, apercu: null };
// Au-delà, l'envoi part sans aperçu plutôt que d'attendre sans fin.
const DELAI = 15_000;

// Le nombre de pages et la page 1 en photo (réduite comme une photo), lus par pdf.js, chargé seulement ici. Un PDF illisible
// ou protégé, un navigateur trop ancien, ou pdf.js qui ne répond pas : null, le PDF part quand même, sans aperçu.
export async function lirePdf(fichier: File): Promise<{ pages: number | null; apercu: Blob | null }> {
	let tache: { destroy: () => Promise<void> } | undefined;
	let minuteur: ReturnType<typeof setTimeout> | undefined;
	const delai = new Promise<typeof RIEN>((fin) => {
		minuteur = setTimeout(() => {
			void tache?.destroy();
			fin(RIEN);
		}, DELAI);
	});
	try {
		return await Promise.race([lire(fichier, (t) => (tache = t)), delai]);
	} finally {
		clearTimeout(minuteur);
	}
}

async function lire(fichier: File, suivre: (tache: { destroy: () => Promise<void> }) => void): Promise<{ pages: number | null; apercu: Blob | null }> {
	let document_;
	try {
		const [pdfjs, travailleur] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
		pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
		// Sans eval : la politique de sécurité de l'appli l'interdit.
		const tache = pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()), isEvalSupported: false });
		suivre(tache);
		document_ = await tache.promise;
	} catch {
		return RIEN;
	}
	try {
		return { pages: document_.numPages, apercu: await premierePage(document_) };
	} catch {
		return { pages: document_.numPages, apercu: null };
	} finally {
		await document_.destroy();
	}
}

type DocumentPdf = { getPage: (n: number) => Promise<PagePdf> };
type PagePdf = {
	getViewport: (o: { scale: number }) => { width: number; height: number };
	render: (o: { canvas: HTMLCanvasElement; viewport: { width: number; height: number } }) => { promise: Promise<void> };
};

async function premierePage(document_: DocumentPdf): Promise<Blob> {
	const page = await document_.getPage(1);
	const taille = page.getViewport({ scale: 1 });
	// Côté long à 1600 px, comme une photo : reduirePhoto la ramène ensuite sous 200 Ko.
	const viewport = page.getViewport({ scale: Math.min(4, 1600 / Math.max(taille.width, taille.height)) });
	const toile = document.createElement('canvas');
	toile.width = Math.round(viewport.width);
	toile.height = Math.round(viewport.height);
	await page.render({ canvas: toile, viewport }).promise;
	const image = await new Promise<Blob | null>((r) => toile.toBlob(r, 'image/jpeg', 0.92));
	if (!image) throw new Error('Aperçu impossible');
	return reduirePhoto(new File([image], 'apercu.jpg', { type: 'image/jpeg' }));
}
