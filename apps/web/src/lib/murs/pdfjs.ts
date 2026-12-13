// pdf.js (environ 440 Ko) et son worker (1,3 Mo) ne se chargent qu'au besoin : jamais avec les pages de l'appli.
export async function chargerPdfjs() {
	const [pdfjs, travailleur] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
	pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
	return pdfjs;
}
