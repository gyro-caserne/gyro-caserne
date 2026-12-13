import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

const debuts = [{ debut: '2026-11-09T20:00', durees: [2, 3] }];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data: { duree: null, debuts: [], durees: [2, 3], ...data }, form } }).body;

describe('Partir sans remplaçant', () => {
	it('le choix : quelques heures (le jour de l’astreinte), des gardes, un créneau ; un chef doit accepter', () => {
		const html = page({ debuts });
		expect(html).toMatch(/<h1[^>]*>Partir sans remplaçant<\/h1>/);
		expect(html).toContain('Un chef doit accepter. Jusque-là, vous restez prévu.');
		expect(html).toContain('href="/remplacements/partir?duree=court"');
		expect(html).toContain('href="/remplacements/demander?mode=partir"');
		expect(html).toContain('href="/remplacements/partir?duree=creneau"');
		expect(page({})).not.toContain('duree=court');
	});

	it('un créneau : début, fin, motif obligatoire dans la liste, précision facultative, « Envoyer au chef »', () => {
		const html = page({ duree: 'creneau' });
		expect(html).toMatch(/<h1[^>]*>Partir sur un créneau<\/h1>/);
		expect(html).toMatch(/<input[^>]*name="debut"[^>]*type="datetime-local"[^>]*required/);
		expect(html).toMatch(/<input[^>]*name="fin"[^>]*type="datetime-local"[^>]*required/);
		expect(html).toMatch(/<legend[^>]*>Motif<\/legend>/);
		for (const r of ['Malade', 'Imprévu professionnel', 'Imprévu familial', 'Autre']) expect(html).toMatch(new RegExp(`<input[^>]*name="raison"[^>]*value="${r}"`));
		expect(html).toMatch(/<input[^>]*name="raison"[^>]*required/);
		expect(html).toContain('Précision (facultative)');
		expect(html).toContain('Le motif n’est vu que par vous et les chefs.');
		expect(html).toMatch(/<button[^>]*type="submit"[^>]*>[\s\S]*?Envoyer au chef/);
		expect(html).toContain('<input type="hidden" name="duree" value="creneau"');
	});

	it('quelques heures : le début et la durée ; sans plage libre, l’écran le dit', () => {
		const html = page({ duree: 'court', debuts });
		expect(html).toMatch(/<h1[^>]*>Partir quelques heures<\/h1>/);
		expect(html).toContain('name="heures"');
		expect(html).toContain('Motif');
		expect(page({ duree: 'court' })).toContain('Aucune plage libre aujourd’hui.');
	});

	it('un refus du socle est dit en tête', () => {
		expect(page({ duree: 'creneau' }, { message: 'Le créneau doit commencer pendant votre astreinte.' })).toMatch(/role="alert"[^>]*>Le créneau doit commencer pendant votre astreinte\./);
	});
});
