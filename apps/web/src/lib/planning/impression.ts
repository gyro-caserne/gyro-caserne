// La feuille de l'année (A4 en paysage) : réduite à l'impression quand le bas de la page déborderait.
// Mesures prises sur la feuille imprimée, en points d'écran : 733 de haut, des lignes de 16,2, environ 40 caractères par ligne
// dans une colonne ; les mois et le titre laissent la place de 12 lignes en bas.
const HAUTEUR = 733;
const LIGNE = 16.2;
const LIGNES_LIBRES = 12;
const PAR_LIGNE = 40;
const MINIMUM = 0.55;

const lignes = (textes: string[]) => textes.reduce((n, t) => n + Math.max(1, Math.ceil(t.length / PAR_LIGNE)), 0);

// Les manœuvres vont sur trois colonnes, les fêtes sur une : la plus haute des deux décide.
export function reductionImpression(manoeuvres: string[], fetes: string[]): number {
	const bas = Math.max(Math.ceil(lignes(manoeuvres) / 3), lignes(fetes));
	if (bas <= LIGNES_LIBRES) return 1;
	const reduction = HAUTEUR / (HAUTEUR - LIGNES_LIBRES * LIGNE + bas * LIGNE);
	return Math.max(MINIMUM, Math.floor(reduction * 20) / 20);
}
