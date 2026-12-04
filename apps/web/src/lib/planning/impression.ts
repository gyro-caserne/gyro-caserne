// La feuille de l'année (A4 en paysage) : réduite à l'impression quand le bas de la page déborderait.
// Mesures prises sur la feuille imprimée, en points d'écran : 733 de haut, des lignes de 16,2, environ 40 caractères par ligne
// dans une colonne ; les mois et le titre laissent la place de 12 lignes en bas.
const HAUTEUR = 733;
const LIGNE = 16.2;
const LIGNES_LIBRES = 12;
const PAR_LIGNE = 40;
const MINIMUM = 0.55;

// Réduite, la page garde sa largeur de feuille : une colonne y tient d'autant plus de caractères par ligne.
const lignes = (textes: string[], reduction: number) => textes.reduce((n, t) => n + Math.max(1, Math.ceil((t.length * reduction) / PAR_LIGNE)), 0);

// Les manœuvres vont sur trois colonnes, les fêtes sur une : la plus haute des deux décide.
// On essaie 100 %, puis 95 %, et ainsi de suite jusqu'à ce que tout tienne, jamais sous 55 %.
export function reductionImpression(manoeuvres: string[], fetes: string[]): number {
	for (let pas = 20; pas > MINIMUM * 20; pas--) {
		const reduction = pas / 20;
		const bas = Math.max(Math.ceil(lignes(manoeuvres, reduction) / 3), lignes(fetes, reduction));
		if (bas <= LIGNES_LIBRES || (HAUTEUR - LIGNES_LIBRES * LIGNE + bas * LIGNE) * reduction <= HAUTEUR) return reduction;
	}
	return MINIMUM;
}

// Les équipes convoquées à une manœuvre, par leur numéro : « équipes 1 et 4 », « tout le centre ».
export function convoquesImprimes(convoques: 'tous' | number[], numero: (id: number) => number | null): string {
	if (convoques === 'tous') return 'tout le centre';
	const numeros = convoques.map(numero);
	const connus = numeros.filter((n) => n !== null).sort((a, b) => a - b);
	const archivee = numeros.includes(null);
	if (connus.length === 0) return 'équipe archivée';
	const liste = [...connus.map(String), ...(archivee ? ['une équipe archivée'] : [])];
	const texte = liste.length === 1 ? liste[0] : `${liste.slice(0, -1).join(', ')} et ${liste.at(-1)}`;
	return `${connus.length > 1 ? 'équipes' : 'équipe'} ${texte}`;
}

// L'appli installée sur iPhone ignore la commande d'impression : on y partage la page (ou copie son lien) pour l'ouvrir dans Safari.
export function voieImpression(p: { ios: boolean; installee: boolean; partage: boolean }): 'imprimer' | 'partager' | 'copier' {
	if (!p.ios || !p.installee) return 'imprimer';
	return p.partage ? 'partager' : 'copier';
}
