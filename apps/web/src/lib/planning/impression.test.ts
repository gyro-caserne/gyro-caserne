import { describe, expect, it } from 'vitest';
import { convoquesImprimes, reductionImpression, voieImpression } from './impression.ts';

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

describe('les équipes convoquées à une manœuvre, en toutes lettres', () => {
	const numero = (id: number) => (id < 10 ? id : null);
	it('tout le centre, une équipe, plusieurs dans l’ordre des numéros', () => {
		expect(convoquesImprimes('tous', numero)).toBe('tout le centre');
		expect(convoquesImprimes([2], numero)).toBe('équipe 2');
		expect(convoquesImprimes([4, 1], numero)).toBe('équipes 1 et 4');
		expect(convoquesImprimes([4, 1, 2], numero)).toBe('équipes 1, 2 et 4');
	});
	it('une équipe archivée depuis : dite comme telle, sans numéro inventé', () => {
		expect(convoquesImprimes([99], numero)).toBe('équipe archivée');
		expect(convoquesImprimes([1, 99], numero)).toBe('équipe 1 et une équipe archivée');
	});
	it('réduite, une colonne tient plus de caractères par ligne : la page ne se réduit que du nécessaire', () => {
		// Mesuré à l'aperçu d'impression : une colonne tient 48 caractères à 100 %, 65 à 80 %.
		// 60 lignes de 45 caractères : deux lignes chacune à 100 %, une seule à 80 % ; on réduisait à 60 %.
		const moyennes = Array.from({ length: 60 }, () => 'lundi 19 janvier, 8 h 30 Feux, équipes 3 et 4');
		expect(reductionImpression(moyennes, [])).toBe(0.8);
	});

	it('des convoqués allongent la liste : la page se réduit plus tôt', () => {
		const sans = manoeuvres(30).map((m) => m.texte);
		expect(reductionImpression(sans.map((t) => `${t}, équipes 1, 2 et 4`), [])).toBeLessThan(reductionImpression(sans, []));
	});
});

describe('imprimer depuis le téléphone', () => {
	it('partout : la fenêtre d’impression du navigateur', () => {
		expect(voieImpression({ ios: false, installee: false, partage: true })).toBe('imprimer');
		expect(voieImpression({ ios: false, installee: true, partage: true })).toBe('imprimer');
		expect(voieImpression({ ios: true, installee: false, partage: true })).toBe('imprimer');
	});
	it('l’appli installée sur iPhone n’imprime pas : partager la page, sinon copier son lien', () => {
		expect(voieImpression({ ios: true, installee: true, partage: true })).toBe('partager');
		expect(voieImpression({ ios: true, installee: true, partage: false })).toBe('copier');
	});
});
