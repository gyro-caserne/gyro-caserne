import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (form: unknown = null) => render(Page as any, { props: { data: { id: 7, texte: 'nuit du lundi 9 novembre' }, form } }).body;

describe('Partir sans remplaçant après une demande sans preneur', () => {
	it('la période, ce qui arrive à la demande, le motif et « Envoyer au chef »', () => {
		const html = page();
		expect(html).toMatch(/<h1[^>]*>Partir sans remplaçant<\/h1>/);
		expect(html).toContain('Nuit du lundi 9 novembre');
		expect(html).toContain('Elle sera close, et vos collègues ne la verront plus.');
		expect(html).toMatch(/<input[^>]*name="raison"[^>]*required/);
		expect(html).toContain('Envoyer au chef');
		expect(html).toMatch(/href="\/remplacements\/7"/);
		expect(page({ message: 'Choisissez un motif.' })).toMatch(/role="alert"[^>]*>Choisissez un motif\./);
	});
});
