import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SelecteurNiveaux from './SelecteurNiveaux.svelte';

const niveaux = [{ libelle: 'Rien de plus', phrase: 'Rien dans ce domaine.' }];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const html = (props: Record<string, unknown>) => render(SelecteurNiveaux as any, { props: { name: 'n', legende: 'Planning', niveaux, ...props } }).body.replace(/<!--.*?-->/g, '');
const texte = (props: Record<string, unknown>) => html(props).replace(/<[^>]+>/g, '');

describe('SelecteurNiveaux figé', () => {
	it('le niveau sur sa ligne, puis sa phrase : ni deux-points ni texte collé', () => {
		expect(html({ valeur: 'sur_mesure', surMesure: true, desactive: true })).toMatch(/<p class="phrase[^"]*"><strong class="niveau[^"]*">Sur mesure<\/strong>Des droits choisis un par un, détaillés plus bas\.<\/p>/);
		expect(html({ valeur: 0, desactive: true })).toMatch(/<strong class="niveau[^"]*">Rien de plus<\/strong>Rien dans ce domaine\.<\/p>/);
		expect(texte({ valeur: 'sur_mesure', surMesure: true, desactive: true })).not.toContain(' :');
		// Modifiable : la phrase seule, le niveau se lit sur le bouton coché.
		expect(html({ valeur: 0 })).not.toContain('class="niveau');
	});
});
