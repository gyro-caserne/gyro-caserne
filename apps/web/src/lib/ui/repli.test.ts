import { describe, expect, it } from 'vitest';
import { aReplier, LIGNES_VISIBLES } from './repli.ts';

describe('repli d’un texte long', () => {
	it('six lignes visibles', () => {
		expect(LIGNES_VISIBLES).toBe(6);
	});

	it('replié seulement s’il cache plus d’une ligne : on ne cache pas une ligne seule derrière « Lire la suite »', () => {
		// Lignes de 23 px ; six visibles, 138 px.
		expect(aReplier({ scrollHeight: 138, clientHeight: 138 }, 23)).toBe(false);
		expect(aReplier({ scrollHeight: 161, clientHeight: 138 }, 23)).toBe(false);
		expect(aReplier({ scrollHeight: 184, clientHeight: 138 }, 23)).toBe(true);
		expect(aReplier({ scrollHeight: 900, clientHeight: 138 }, 23)).toBe(true);
	});
});
