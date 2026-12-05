// La feuille de l'année, en paysage, A4 ou A3 : réduite à l'impression quand le bas de la page déborderait.
// Mesures prises sur la feuille A4 imprimée, en points d'écran. 733 de haut, des lignes de 16,2, et 48 caractères par ligne
// dans une colonne à 100 %, comptés 40 par prudence. Les mois et le titre laissent la place de 12 lignes en bas.
const HAUTEUR = 733;
const LIGNE = 16.2;
const LIGNES_LIBRES = 12;
const PAR_LIGNE = 40;
const MINIMUM = 0.55;

export type FormatFeuille = 'a4' | 'a3';
export const FORMATS: FormatFeuille[] = ['a4', 'a3'];
// En A3, la feuille est 1,41 fois plus grande que l'A4 : le texte y est 1,25 fois plus grand, et il reste encore de la place.
export const ECHELLE: Record<FormatFeuille, number> = { a4: 1, a3: 1.25 };
// La place sur la feuille, comptée en points de l'A4 au texte agrandi.
const PLACE: Record<FormatFeuille, number> = { a4: 1, a3: Math.SQRT2 / ECHELLE.a3 };

// Réduite, la page garde sa largeur de feuille, et une colonne y tient d'autant plus de caractères par ligne.
const lignes = (textes: string[], reduction: number, parLigne: number) => textes.reduce((n, t) => n + Math.max(1, Math.ceil((t.length * reduction) / parLigne)), 0);

// Les manœuvres vont sur trois colonnes, les fêtes sur une : la plus haute des deux décide.
// On essaie 100 %, puis 95 %, et ainsi de suite jusqu'à ce que tout tienne, jamais sous 55 %. En A3, s'y ajoute ECHELLE.
export function reductionImpression(manoeuvres: string[], fetes: string[], format: FormatFeuille = 'a4'): number {
	const place = PLACE[format];
	const hauteur = HAUTEUR * place;
	const parLigne = PAR_LIGNE * place;
	const libres = LIGNES_LIBRES + Math.floor((hauteur - HAUTEUR) / LIGNE + 1e-9);
	for (let pas = 20; pas > MINIMUM * 20; pas--) {
		const reduction = pas / 20;
		const bas = Math.max(Math.ceil(lignes(manoeuvres, reduction, parLigne) / 3), lignes(fetes, reduction, parLigne));
		if (bas <= libres || (HAUTEUR - LIGNES_LIBRES * LIGNE + bas * LIGNE) * reduction <= hauteur) return reduction;
	}
	return MINIMUM;
}

// Les équipes convoquées à une manœuvre, par leur numéro, comme « équipes 1 et 4 » ou « tout le centre ».
// Aucune équipe enregistrée (cas qui ne devrait pas arriver) : rien.
export function convoquesImprimes(convoques: 'tous' | number[], numero: (id: number) => number | null): string | null {
	if (convoques === 'tous') return 'tout le centre';
	if (convoques.length === 0) return null;
	const numeros = convoques.map(numero);
	const connus = numeros.filter((n) => n !== null).sort((a, b) => a - b);
	const archivees = numeros.length - connus.length;
	const pluriel = numeros.length > 1 ? 'équipes' : 'équipe';
	if (connus.length === 0) return `${pluriel} ${archivees > 1 ? 'archivées' : 'archivée'}`;
	const liste = [...connus.map(String), ...(archivees === 0 ? [] : [archivees === 1 ? 'une archivée' : `${archivees} archivées`])];
	return `${pluriel} ${liste.length === 1 ? liste[0] : `${liste.slice(0, -1).join(', ')} et ${liste.at(-1)}`}`;
}

// L'appli installée sur iPhone ignore la commande d'impression. On y partage la page (ou copie son lien) pour l'ouvrir dans Safari.
export function voieImpression(p: { ios: boolean; installee: boolean; partage: boolean }): 'imprimer' | 'partager' | 'copier' {
	if (!p.ios || !p.installee) return 'imprimer';
	return p.partage ? 'partager' : 'copier';
}

// Partage fermé sans choix : rien ne change. Partage refusé ou absent : on passe à la copie du lien.
export async function partagerPage(nav: { share?: (d: { title: string; url: string }) => Promise<void> }, titre: string, url: string): Promise<'fait' | 'copier'> {
	if (!nav.share) return 'copier';
	try {
		await nav.share({ title: titre, url });
		return 'fait';
	} catch (e) {
		return (e as Error).name === 'AbortError' ? 'fait' : 'copier';
	}
}

export async function copierLien(nav: { clipboard?: { writeText: (t: string) => Promise<void> } }, url: string): Promise<'ok' | 'echec'> {
	try {
		if (!nav.clipboard) return 'echec';
		await nav.clipboard.writeText(url);
		return 'ok';
	} catch {
		return 'echec';
	}
}
