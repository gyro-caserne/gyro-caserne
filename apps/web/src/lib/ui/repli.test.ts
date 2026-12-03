import { describe, expect, it } from "vitest";
import { aReplier, LIGNES_VISIBLES, surveillerRepli } from "./repli.ts";

describe("repli d’un texte long", () => {
	it("six lignes visibles", () => {
		expect(LIGNES_VISIBLES).toBe(6);
	});

	it("replié seulement s’il cache plus d’une ligne : on ne cache pas une ligne seule derrière « Lire la suite »", () => {
		// Lignes de 23 px ; six visibles, 138 px.
		expect(aReplier({ scrollHeight: 138, clientHeight: 138 }, 23)).toBe(false);
		expect(aReplier({ scrollHeight: 161, clientHeight: 138 }, 23)).toBe(false);
		expect(aReplier({ scrollHeight: 184, clientHeight: 138 }, 23)).toBe(true);
		expect(aReplier({ scrollHeight: 900, clientHeight: 138 }, 23)).toBe(true);
	});
});

describe("mesure du repli refaite", () => {
	// Un faux observateur de taille : on déclenche ses rappels à la main.
	const environnement = () => {
		let rappel: (
			entrees: { contentRect: { width: number } }[],
		) => void = () => {};
		let observe: unknown = null;
		let coupe = false;
		let pretes: () => void = () => {};
		const polices = { ready: new Promise<void>((r) => (pretes = r)) };
		class Observateur {
			constructor(f: typeof rappel) {
				rappel = f;
			}
			observe(e: unknown) {
				observe = e;
			}
			disconnect() {
				coupe = true;
			}
		}
		const largeur = (width: number) => rappel([{ contentRect: { width } }]);
		return {
			env: {
				polices,
				Observateur: Observateur as unknown as typeof ResizeObserver,
			},
			largeur,
			pretes,
			observe: () => observe,
			coupe: () => coupe,
		};
	};

	it("une fois les polices chargées, puis à chaque changement de largeur (rotation) ; pas pour un changement de hauteur ; plus rien une fois arrêtée", async () => {
		const e = environnement();
		const texte = {} as Element;
		let mesures = 0;
		const arreter = surveillerRepli(texte, () => mesures++, e.env);
		expect(e.observe()).toBe(texte);
		// Le premier rappel, à l'observation : la mesure est déjà faite.
		e.largeur(360);
		expect(mesures).toBe(0);
		e.pretes();
		await Promise.resolve();
		expect(mesures).toBe(1);
		// Replier ou déplier change la hauteur seule : pas de nouvelle mesure.
		e.largeur(360);
		expect(mesures).toBe(1);
		e.largeur(740);
		expect(mesures).toBe(2);
		arreter();
		expect(e.coupe()).toBe(true);
	});

	it("sans observateur ni polices (vieux navigateur) : rien ne casse", () => {
		expect(() => surveillerRepli({} as Element, () => {}, {})()).not.toThrow();
	});
});
