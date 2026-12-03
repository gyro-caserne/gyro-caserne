// Un texte long de publication se replie à quelques lignes, avec « Lire la suite ».
export const LIGNES_VISIBLES = 6;

// Replié seulement s'il cache plus d'une ligne : une ligne seule ne vaut pas un geste de plus.
export function aReplier(texte: { scrollHeight: number; clientHeight: number }, hauteurLigne: number): boolean {
	return texte.scrollHeight - texte.clientHeight > hauteurLigne;
}
