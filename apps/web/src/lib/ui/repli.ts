// Un texte long de publication se replie à quelques lignes, avec « Lire la suite ».
export const LIGNES_VISIBLES = 6;

// Replié seulement s'il cache plus d'une ligne : une ligne seule ne vaut pas un geste de plus.
export function aReplier(
	texte: { scrollHeight: number; clientHeight: number },
	hauteurLigne: number,
): boolean {
	return texte.scrollHeight - texte.clientHeight > hauteurLigne;
}

type Environnement = {
	polices?: { ready: Promise<unknown> };
	Observateur?: typeof ResizeObserver;
};

// La mesure se refait une fois les polices chargées (le texte change de hauteur) et quand sa largeur change (rotation).
// Pas quand seule sa hauteur change : c'est le repli lui-même. Rend de quoi tout arrêter.
export function surveillerRepli(
	texte: Element,
	mesurer: () => void,
	env: Environnement = {
		polices: document.fonts,
		Observateur: globalThis.ResizeObserver,
	},
): () => void {
	let fini = false;
	void env.polices?.ready.then(() => {
		if (!fini) mesurer();
	});
	let largeur: number | null = null;
	const observateur = env.Observateur
		? new env.Observateur((entrees) => {
				const l = Math.round(entrees[0]?.contentRect.width ?? 0);
				const avant = largeur;
				largeur = l;
				if (avant !== null && avant !== l) mesurer();
			})
		: null;
	observateur?.observe(texte);
	return () => {
		fini = true;
		observateur?.disconnect();
	};
}
