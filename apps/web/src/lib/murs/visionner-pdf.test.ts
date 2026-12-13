import { describe, expect, it } from 'vitest';
import { echelleDeRendu, PIXELS_MAX, pagesAGarder } from './visionner-pdf.ts';

// Une page A4 (en points PDF) et l'écran d'un iPhone, sous les boutons de la visionneuse.
const A4 = { largeur: 595, hauteur: 842 };
const IPHONE = { largeur: 374, hauteur: 664 };

describe('echelleDeRendu', () => {
	it('la page à la largeur de l’écran, en pixels réels, deux fois plus fine pour le zoom', () => {
		// Écran d'ordinateur, ratio 1 : la page tient en hauteur.
		expect(echelleDeRendu(A4, { largeur: 1200, hauteur: 400 }, 1)).toBeCloseTo((400 / 842) * 2, 5);
		// Ratio 2 : deux fois plus de pixels de côté.
		expect(echelleDeRendu(A4, { largeur: 1200, hauteur: 400 }, 2)).toBeCloseTo((400 / 842) * 4, 5);
	});

	it('jamais plus de 4 millions de pixels ni plus de 4096 de côté : la mémoire du téléphone tient', () => {
		const e = echelleDeRendu(A4, IPHONE, 3);
		expect(A4.largeur * e * A4.hauteur * e).toBeLessThanOrEqual(PIXELS_MAX + 1);
		// Encore plus net que l'écran (374 points à 3 pixels).
		expect(A4.largeur * e).toBeGreaterThan(IPHONE.largeur * 3);
		// Un ticket de caisse très long.
		const ticket = { largeur: 200, hauteur: 6000 };
		expect(ticket.hauteur * echelleDeRendu(ticket, { largeur: 2000, hauteur: 2000 }, 3)).toBeLessThanOrEqual(4096);
	});

	it('un cadre encore sans taille, un ratio absent : une échelle utilisable', () => {
		expect(echelleDeRendu(A4, { largeur: 0, hauteur: 0 }, 0)).toBeGreaterThan(0);
	});
});

describe('pagesAGarder', () => {
	it('la page vue d’abord, puis la suivante, puis la précédente ; rien hors du document', () => {
		expect(pagesAGarder(0, 1)).toEqual([0]);
		expect(pagesAGarder(0, 5)).toEqual([0, 1]);
		expect(pagesAGarder(2, 5)).toEqual([2, 3, 1]);
		expect(pagesAGarder(4, 5)).toEqual([4, 3]);
	});
});

