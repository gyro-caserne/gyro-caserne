import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { remettreEnPlaceApresClavier } from './clavier-ios.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

// Une fenêtre de test : ses écouteurs, l'image suivante à la main, le champ qui a le focus.
function fenetre(userAgent: string, maxTouchPoints = 5) {
	const ecouteurs = new Map<string, (e: { target: unknown }) => void>();
	const vue = new Map<string, () => void>();
	const horloge = { t: 1000 };
	const images: (() => void)[] = [];
	const actif = { matches: (s: string) => s.includes('input') && champ };
	let champ = false;
	const win = {
		navigator: { userAgent, maxTouchPoints },
		scrollX: 0,
		scrollY: 320,
		scrollTo: vi.fn(),
		requestAnimationFrame: (f: () => void) => images.push(f),
		cancelAnimationFrame: vi.fn(),
		performance: { now: () => horloge.t },
		document: { get activeElement() { return actif; }, addEventListener: (t: string, f: (e: { target: unknown }) => void) => ecouteurs.set(t, f), removeEventListener: (t: string) => ecouteurs.delete(t) },
		visualViewport: { addEventListener: (t: string, f: () => void) => vue.set(t, f), removeEventListener: (t: string) => vue.delete(t) }
	};
	// Un vrai champ, et un bouton (pas de clavier).
	const zone = { matches: (s: string) => s.includes('textarea') };
	const bouton = { matches: () => false };
	return {
		win: win as unknown as Window,
		ecouteurs,
		vue,
		images,
		focus: (oui: boolean) => (champ = oui),
		imageSuivante: () => images.splice(0).forEach((f) => f()),
		perte: (cible: unknown = zone) => ecouteurs.get('focusout')!({ target: cible }),
		redimension: () => vue.get('resize')!(),
		attendre: (ms: number) => (horloge.t += ms),
		bouton
	};
}

describe('la page remise en place après le clavier (iPhone)', () => {
	it('sur iPhone et iPad : un écouteur de perte de focus et un de redimensionnement ; retirés au départ', () => {
		for (const [ua, points] of [[IPHONE, 5], [MAC, 5]] as const) {
			const f = fenetre(ua, points);
			const arreter = remettreEnPlaceApresClavier(f.win);
			expect([...f.ecouteurs.keys()]).toEqual(['focusout']);
			expect([...f.vue.keys()]).toEqual(['resize']);
			arreter();
			expect(f.ecouteurs.size + f.vue.size).toBe(0);
		}
	});

	it('rien sur Android ni sur ordinateur', () => {
		for (const [ua, points] of [[ANDROID, 5], [MAC, 0]] as const) {
			const f = fenetre(ua, points);
			remettreEnPlaceApresClavier(f.win);
			expect(f.ecouteurs.size + f.vue.size).toBe(0);
		}
	});

	it('plus aucun champ n’a le focus : la page est remise à sa place, à l’image suivante', () => {
		const f = fenetre(IPHONE);
		remettreEnPlaceApresClavier(f.win);
		f.perte();
		expect(f.win.scrollTo).not.toHaveBeenCalled();
		f.imageSuivante();
		expect(f.win.scrollTo).toHaveBeenCalledWith(0, 320);
		// Le clavier finit de se fermer juste après : encore une remise en place.
		f.attendre(300);
		f.redimension();
		f.imageSuivante();
		expect(f.win.scrollTo).toHaveBeenCalledTimes(2);
	});

	it('le focus passe à un autre champ (clavier toujours ouvert) : rien ne bouge', () => {
		const f = fenetre(IPHONE);
		remettreEnPlaceApresClavier(f.win);
		f.focus(true);
		f.perte();
		f.redimension();
		f.imageSuivante();
		expect(f.win.scrollTo).not.toHaveBeenCalled();
	});

	it('hors clavier (barre de Safari qui se rétracte au défilement, zoom) : un redimensionnement sans perte de focus récente ne fait rien', () => {
		const f = fenetre(IPHONE);
		remettreEnPlaceApresClavier(f.win);
		f.redimension();
		f.imageSuivante();
		expect(f.win.scrollTo).not.toHaveBeenCalled();
		// Longtemps après la fermeture du clavier : plus rien non plus.
		f.perte();
		f.imageSuivante();
		f.attendre(2000);
		f.redimension();
		f.imageSuivante();
		expect(f.win.scrollTo).toHaveBeenCalledTimes(1);
	});

	it('un bouton qui perd le focus (pas de clavier) : rien, ni sur le moment ni au redimensionnement', () => {
		const f = fenetre(IPHONE);
		remettreEnPlaceApresClavier(f.win);
		f.perte(f.bouton);
		f.redimension();
		f.imageSuivante();
		expect(f.win.scrollTo).not.toHaveBeenCalled();
	});
});

describe('posé une seule fois', () => {
	it('par le layout racine, pour toute l’appli', () => {
		const racine = readFileSync(new URL('../routes/+layout.svelte', import.meta.url), 'utf8');
		expect(racine.match(/\$effect\(\(\) => remettreEnPlaceApresClavier\(window\)\)/g)).toHaveLength(1);
	});
});
