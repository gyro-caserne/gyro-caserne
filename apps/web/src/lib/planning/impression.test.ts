import { describe, expect, it } from 'vitest';
import { convoquesImprimes, copierLien, ECHELLE, partagerPage, reductionImpression, voieImpression } from './impression.ts';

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

describe('en A3', () => {
	it('le texte est plus grand qu’en A4, et la page se réduit moins', () => {
		expect(ECHELLE).toEqual({ a4: 1, a3: 1.25 });
		expect(reductionImpression([], [], 'a3')).toBe(1);
		for (const n of [40, 60, 90]) {
			const a4 = reductionImpression(manoeuvres(n).map((m) => m.texte), fetes(4));
			const a3 = reductionImpression(manoeuvres(n).map((m) => m.texte), fetes(4), 'a3');
			expect(a3, `${n} manœuvres`).toBeGreaterThan(a4);
			expect(a3 * ECHELLE.a3, `${n} manœuvres`).toBeGreaterThan(a4);
		}
		expect(reductionImpression(manoeuvres(40).map((m) => m.texte), fetes(4), 'a3')).toBe(1);
		expect(reductionImpression(manoeuvres(500).map((m) => m.texte), fetes(4), 'a3')).toBe(0.55);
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
	it('une équipe archivée depuis est dite comme telle, sans numéro inventé, et l’accord suit le nombre d’équipes', () => {
		expect(convoquesImprimes([99], numero)).toBe('équipe archivée');
		expect(convoquesImprimes([98, 99], numero)).toBe('équipes archivées');
		expect(convoquesImprimes([1, 99], numero)).toBe('équipes 1 et une archivée');
		expect(convoquesImprimes([1, 2, 98, 99], numero)).toBe('équipes 1, 2 et 2 archivées');
	});
	it('sans équipe enregistrée, rien n’est ajouté au thème', () => {
		expect(convoquesImprimes([], numero)).toBeNull();
	});
	it('réduite, une colonne tient plus de caractères par ligne, et la page ne se réduit que du nécessaire', () => {
		// Mesuré à l'aperçu d'impression, une colonne tient 48 caractères à 100 % et environ 60 à 80 %.
		// PAR_LIGNE en compte 40 par prudence. 60 lignes de 45 caractères comptaient deux lignes chacune et réduisaient la page à 60 %.
		const moyennes = Array.from({ length: 60 }, () => 'lundi 19 janvier, 8 h 30 Feux, équipes 3 et 4');
		expect(reductionImpression(moyennes, [])).toBeGreaterThanOrEqual(0.75);
	});

	it('des convoqués allongent la liste, et la page se réduit plus tôt', () => {
		const sans = manoeuvres(30).map((m) => m.texte);
		expect(reductionImpression(sans.map((t) => `${t}, équipes 1, 2 et 4`), [])).toBeLessThan(reductionImpression(sans, []));
	});
});

describe('imprimer depuis le téléphone', () => {
	it('partout ailleurs, la fenêtre d’impression du navigateur', () => {
		expect(voieImpression({ ios: false, installee: false, partage: true })).toBe('imprimer');
		expect(voieImpression({ ios: false, installee: true, partage: true })).toBe('imprimer');
		expect(voieImpression({ ios: true, installee: false, partage: true })).toBe('imprimer');
	});
	it('l’appli installée sur iPhone n’imprime pas, elle partage la page ou copie son lien', () => {
		expect(voieImpression({ ios: true, installee: true, partage: true })).toBe('partager');
		expect(voieImpression({ ios: true, installee: true, partage: false })).toBe('copier');
	});

	const url = 'https://exemple.fr/planning/imprimer?annee=2026';
	const refus = (name: string) => () => Promise.reject(Object.assign(new Error(name), { name }));
	it('partager la page envoie son adresse ; fermé sans choix, rien ne change ; refusé, on passe à la copie du lien', async () => {
		let envoye: unknown = null;
		expect(await partagerPage({ share: async (d) => void (envoye = d) }, 'Planning 2026', url)).toBe('fait');
		expect(envoye).toEqual({ title: 'Planning 2026', url });
		expect(await partagerPage({ share: refus('AbortError') }, 'Planning 2026', url)).toBe('fait');
		expect(await partagerPage({ share: refus('NotAllowedError') }, 'Planning 2026', url)).toBe('copier');
		expect(await partagerPage({}, 'Planning 2026', url)).toBe('copier');
	});
	it('copier le lien réussit ou échoue sans planter', async () => {
		let copie = '';
		expect(await copierLien({ clipboard: { writeText: async (t) => void (copie = t) } }, url)).toBe('ok');
		expect(copie).toBe(url);
		expect(await copierLien({ clipboard: { writeText: refus('NotAllowedError') } }, url)).toBe('echec');
		expect(await copierLien({}, url)).toBe('echec');
	});
});
