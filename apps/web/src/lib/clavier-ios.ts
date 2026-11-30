import { estIOS } from './installation.ts';

// Défaut connu de WebKit (iPhone, surtout l'appli installée) : le clavier fermé, la page peut rester décalée, un grand vide en haut,
// jusqu'à fermer l'appli. Quand un champ qui ouvre le clavier perd le focus et qu'aucun autre ne le prend, on la remet à sa place.
// Seulement sur iPhone et iPad, Safari compris.
const CHAMPS = 'input:not([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=file], [type=range], [type=color], [type=image]), textarea, select, [contenteditable]';
// Le clavier met un moment à se fermer : les redimensionnements de cette fenêtre en viennent. Hors de là (barre de Safari qui se
// rétracte au défilement, zoom), on ne touche à rien, pour ne pas donner d'à-coup en plein défilement.
const FERMETURE_MS = 800;

export function remettreEnPlaceApresClavier(win: Window): () => void {
	if (!estIOS(win.navigator)) return () => {};
	let image = 0;
	let jusqua = 0;
	const remettre = () => {
		win.cancelAnimationFrame(image);
		// À l'image suivante : le focus a fini de passer d'un champ à l'autre.
		image = win.requestAnimationFrame(() => {
			if (!win.document.activeElement?.matches(CHAMPS)) win.scrollTo(win.scrollX, win.scrollY);
		});
	};
	const perte = (e: Event) => {
		if (!(e.target as Element | null)?.matches?.(CHAMPS)) return;
		jusqua = win.performance.now() + FERMETURE_MS;
		remettre();
	};
	const redimension = () => {
		if (win.performance.now() <= jusqua) remettre();
	};
	win.document.addEventListener('focusout', perte);
	win.visualViewport?.addEventListener('resize', redimension);
	return () => {
		win.cancelAnimationFrame(image);
		win.document.removeEventListener('focusout', perte);
		win.visualViewport?.removeEventListener('resize', redimension);
	};
}
