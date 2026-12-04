import { describe, expect, it } from 'vitest';
import { reductionImpression } from './impression.ts';

const manoeuvres = (n: number, theme = 'Feux de forêt') => Array.from({ length: n }, (_, i) => ({ texte: `dimanche ${i % 28} mars, 8 h 30 ${theme}` }));
const fetes = (n: number, nom = 'Sainte-Barbe') => Array.from({ length: n }, () => `${nom}, samedi 4 décembre de 18 h à 2 h, équipe 2`);

describe('la feuille de l’année tient sur une page', () => {
	it('une année ordinaire garde sa taille', () => {
		expect(reductionImpression(manoeuvres(22).map((m) => m.texte), fetes(4))).toBe(1);
		expect(reductionImpression([], [])).toBe(1);
	});

	it('beaucoup de manœuvres ou des fêtes longues : la page se réduit, d’autant plus qu’il y en a, jamais sous 55 %', () => {
		const quarante = reductionImpression(manoeuvres(40).map((m) => m.texte), fetes(4));
		const soixante = reductionImpression(manoeuvres(60).map((m) => m.texte), fetes(4));
		expect(quarante).toBeLessThan(1);
		expect(soixante).toBeLessThan(quarante);
		expect(soixante).toBeGreaterThanOrEqual(0.55);
		expect(reductionImpression(manoeuvres(500).map((m) => m.texte), fetes(4))).toBe(0.55);
		expect(reductionImpression(manoeuvres(10).map((m) => m.texte), fetes(12, 'Méchoui annuel de l’Amicale des sapeurs-pompiers'))).toBeLessThan(1);
		// Un long thème prend deux lignes.
		expect(reductionImpression(manoeuvres(33, 'Exercice de désincarcération sur véhicule lourd en milieu urbain').map((m) => m.texte), [])).toBeLessThan(reductionImpression(manoeuvres(33).map((m) => m.texte), []));
	});
});
