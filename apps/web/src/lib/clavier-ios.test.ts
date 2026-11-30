import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { remettreEnPlaceApresClavier } from './clavier-ios.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

// Une fenêtre de test : ses écouteurs, l'image suivante à la main, le champ qui a le focus.
function fenetre(userAgent: string, maxTouchPoints = 5) {
	const ecouteurs = new Map<string, () => void>();
	const vue = new Map<string, () => void>();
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
		document: { get activeElement() { return actif; }, addEventListener: (t: string, f: () => void) => ecouteurs.set(t, f), removeEventListener: (t: string) => ecouteurs.delete(t) },
		visualViewport: { addEventListener: (t: string, f: () => void) => vue.set(t, f), removeEventListener: (t: string) => vue.delete(t) }
	};
	return { win: win as unknown as Window, ecouteurs, vue, images, focus: (oui: boolean) => (champ = oui), imageSuivante: () => images.splice(0).forEach((f) => f()) };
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
		f.ecouteurs.get('focusout')!();
		expect(f.win.scrollTo).not.toHaveBeenCalled();
		f.imageSuivante();
		expect(f.win.scrollTo).toHaveBeenCalledWith(0, 320);
		f.vue.get('resize')!();
		f.imageSuivante();
		expect(f.win.scrollTo).toHaveBeenCalledTimes(2);
	});

	it('le focus passe à un autre champ (clavier toujours ouvert) : rien ne bouge', () => {
		const f = fenetre(IPHONE);
		remettreEnPlaceApresClavier(f.win);
		f.focus(true);
		f.ecouteurs.get('focusout')!();
		f.vue.get('resize')!();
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
