import { pluriel } from '#lib/pluriel.ts';

// Les fichiers joints à une publication : photos et un PDF. Partagé par le formulaire, le serveur et le mur.

// Comme TAILLE_PDF_MAX du socle (refus au-delà côté serveur).
export const TAILLE_PDF_MAX = 1_000_000;

// Safari, dans l'appli installée, envoie vide ou tronqué un fichier lu sur le téléphone quand le service worker relaie l'envoi :
// on envoie une copie lue en mémoire (les photos le sont déjà, une fois réduites).
export const copieEnMemoire = async (f: File): Promise<Blob> => new Blob([await f.arrayBuffer()], { type: f.type || 'application/pdf' });

export const estPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const estWord = (f: File) => /\.(docx?|odt|rtf)$/i.test(f.name) || f.type === 'application/msword' || f.type.startsWith('application/vnd.openxmlformats-officedocument.wordprocessingml');

// Les fichiers choisis dans « Publier » : les photos, un PDF au plus, ou la raison du refus.
export function trierFichiers(fichiers: File[]): { photos: File[]; pdf: File | null; erreur: string | null } {
	const pdfs = fichiers.filter(estPdf);
	const photos = fichiers.filter((f) => !estPdf(f));
	const erreur = photos.some(estWord) ? 'Enregistrez-le d’abord en PDF.' : pdfs.length > 1 ? 'Un seul PDF par publication.' : pdfs.some((f) => f.size > TAILLE_PDF_MAX) ? 'Ce PDF dépasse 1 Mo.' : null;
	return { photos, pdf: pdfs[0] ?? null, erreur };
}

// Sous le nom du PDF, sur le mur : « 3 pages, 240 Ko », ou le poids seul si les pages n'ont pas pu être lues.
export const detailsPdf = (pdf: { pages: number | null; taille: number }) => [pdf.pages ? pluriel(pdf.pages, 'page') : null, `${Math.max(1, Math.round(pdf.taille / 1024))} Ko`].filter(Boolean).join(', ');
