import { estIOS } from './installation.ts';

// Défaut connu de WebKit (iPhone, surtout l'appli installée) : le clavier fermé, la page peut rester décalée, un grand vide en haut,
// jusqu'à fermer l'appli. Quand plus aucun champ n'a le focus, on la remet à sa place. Seulement sur iPhone et iPad.
const CHAMPS = 'input, textarea, select, [contenteditable]';

export function remettreEnPlaceApresClavier(win: Window): () => void {
	if (!estIOS(win.navigator)) return () => {};
	let image = 0;
	const verifier = () => {
		win.cancelAnimationFrame(image);
		// À l'image suivante : le focus a fini de passer d'un champ à l'autre.
		image = win.requestAnimationFrame(() => {
			if (!win.document.activeElement?.matches(CHAMPS)) win.scrollTo(win.scrollX, win.scrollY);
		});
	};
	win.document.addEventListener('focusout', verifier);
	win.visualViewport?.addEventListener('resize', verifier);
	return () => {
		win.cancelAnimationFrame(image);
		win.document.removeEventListener('focusout', verifier);
		win.visualViewport?.removeEventListener('resize', verifier);
	};
}
