// Un appui à prendre pour la visionneuse : un clic simple sur un lien de photo (marqué `data-visionneuse`) ou de PDF (`data-pdf`).
// Avec Ctrl, Cmd, Maj ou Alt, le navigateur garde la main (nouvel onglet, téléchargement).
type Appui = Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'> & { target: unknown };
type Lien = {
	getAttribute(nom: string): string | null;
	querySelector(s: string): { alt: string } | null;
	closest?(s: string): { querySelectorAll(s: string): ArrayLike<Lien> } | null;
};
export type PhotoVue = { src: string; alt: string };

// Les photos d'une même galerie (`data-galerie`, les photos d'une publication) s'enchaînent ; un lien seul n'ouvre que sa photo.
const appuiSimple = (e: Appui) => !(e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey);

export function photoVisee(e: Appui): { liens: Lien[]; photos: PhotoVue[]; index: number } | null {
	if (!appuiSimple(e)) return null;
	const lien = (e.target as { closest?: (s: string) => Lien | null } | null)?.closest?.('a[data-visionneuse]');
	if (!lien?.getAttribute('href')) return null;
	const galerie = lien.closest?.('[data-galerie]');
	const liens = (galerie ? Array.from(galerie.querySelectorAll('a[data-visionneuse]')) : [lien]).filter((l) => l.getAttribute('href'));
	return {
		liens,
		photos: liens.map((l) => ({ src: l.getAttribute('href')!, alt: l.querySelector('img')?.alt ?? '' })),
		index: Math.max(0, liens.indexOf(lien))
	};
}

// La carte d'un PDF : son adresse, et son nom (`data-pdf`) pour la visionneuse et le fichier téléchargé.
type LienPdf = { getAttribute(nom: string): string | null };
export type PdfVu = { src: string; nom: string };
export function pdfVise(e: Appui): { lien: LienPdf; pdf: PdfVu } | null {
	if (!appuiSimple(e)) return null;
	const lien = (e.target as { closest?: (s: string) => LienPdf | null } | null)?.closest?.('a[data-pdf]');
	const src = lien?.getAttribute('href');
	if (!lien || !src) return null;
	return { lien, pdf: { src, nom: lien.getAttribute('data-pdf') ?? '' } };
}

// Le fichier d'origine, servi pour être enregistré (Content-Disposition: attachment).
export const adresseDeTelechargement = (src: string) => `${src}?telecharger=1`;

// Sur iPhone et iPad, l'appli installée (`navigator.standalone`) n'a pas de retour : un téléchargement y ouvrirait le PDF
// en plein écran, sans issue. Le partage du fichier (« Enregistrer dans Fichiers ») reste dans l'appli. Ailleurs, le lien suffit.
export function moyenDeTelecharger(nav: { standalone?: boolean; canShare?: unknown }): 'partage' | 'lien' {
	return nav.standalone === true && typeof nav.canShare === 'function' ? 'partage' : 'lien';
}

// Ce que fait « Télécharger ». Sur iPhone, appli installée, jamais le lien : le fichier déjà lu, partagé dans le même appui
// (le partage exige un appui récent), ou un avis s'il n'est pas lu.
export type IssueTelechargement = 'lien' | 'partage' | 'pas-pret' | 'introuvable' | 'impossible';
export function issueDuTelechargement(
	nav: { standalone?: boolean; canShare?: (donnees: { files: File[] }) => boolean },
	fichier: File | null,
	introuvable: boolean
): IssueTelechargement {
	if (moyenDeTelecharger(nav) === 'lien') return 'lien';
	if (!fichier) return introuvable ? 'introuvable' : 'pas-pret';
	return nav.canShare!({ files: [fichier] }) ? 'partage' : 'impossible';
}
export const INTROUVABLE = 'Ce PDF ne se charge pas. Vérifiez la connexion, puis rouvrez-le.';
export const AVIS_TELECHARGEMENT: Record<'pas-pret' | 'introuvable' | 'impossible', string> = {
	'pas-pret': 'Le fichier n’est pas encore prêt. Réessayez dans un instant.',
	introuvable: INTROUVABLE,
	impossible: 'Ce téléphone ne peut pas l’enregistrer depuis l’appli. Ouvrez Gyro Caserne dans Safari pour le télécharger.'
};

// Un glisser du doigt : l'axe qui domine décide, au-delà d'un seuil.
const SEUIL_COTE = 60;
const SEUIL_BAS = 90;
export function sensDuGeste(dx: number, dy: number): 'suivante' | 'precedente' | 'fermer' | null {
	if (Math.abs(dx) >= Math.abs(dy)) {
		if (dx <= -SEUIL_COTE) return 'suivante';
		if (dx >= SEUIL_COTE) return 'precedente';
		return null;
	}
	return dy >= SEUIL_BAS ? 'fermer' : null;
}

// Au bout de la galerie, il n'y a rien à montrer : la photo suit le doigt trois fois moins.
export function retenue(dx: number, index: number, nombre: number): number {
	const auBout = (dx > 0 && index === 0) || (dx < 0 && index === nombre - 1);
	return auBout ? Math.round(dx / 3) : dx;
}

// Photo agrandie à deux doigts : le doigt la déplace (le navigateur s'en charge), la galerie ne bouge pas.
export function glisserPermis(echelle: number | undefined): boolean {
	return (echelle ?? 1) <= 1;
}
