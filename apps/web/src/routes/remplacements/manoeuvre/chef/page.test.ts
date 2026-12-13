import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

const secourisme = { id: 1, debut: '2026-11-08T08:30', theme: 'Secourisme', tous: false, demandee: false, demandeId: null };
const barbe = { id: 3, debut: '2026-11-22T08:30', theme: 'Sainte Barbe', tous: true, demandee: false, demandeId: null };
const incendie = { id: 2, debut: '2026-11-15T08:30', theme: 'Incendie', tous: false, demandee: true, demandeId: 9 };
const base = { miennes: [secourisme, barbe], autres: [incendie], choisie: null, sens: null, introuvable: false, depuis: null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data: { ...base, ...data }, form } }).body;

describe('Quitter ou rejoindre une manœuvre', () => {
	it('la liste : mes manœuvres, les autres ; une demande envoyée mène à la demande', () => {
		const html = page({});
		expect(html).toMatch(/<h1[^>]*>Quitter ou rejoindre une manœuvre<\/h1>/);
		expect(html).toContain('Mes manœuvres');
		expect(html).toContain('Les autres manœuvres');
		expect(html).toContain('href="/remplacements/manoeuvre/chef?m=1"');
		expect(html).toContain('tout le centre');
		expect(html).toContain('href="/remplacements/9"');
		expect(html).toContain('demande envoyée');
	});

	it('quitter : le motif est demandé ; rejoindre : sans motif', () => {
		const quitter = page({ choisie: secourisme, sens: 'quitter' });
		expect(quitter).toMatch(/<h1[^>]*>Quitter la manœuvre<\/h1>/);
		expect(quitter).toMatch(/<input[^>]*name="raison"[^>]*required/);
		expect(quitter).toContain('<input type="hidden" name="sens" value="quitter"');
		expect(quitter).toContain('Envoyer au chef');
		const tous = page({ choisie: barbe, sens: 'quitter' });
		expect(tous).toContain('vous êtes noté absent');
		const rejoindre = page({ choisie: { ...incendie, demandee: false, demandeId: null }, sens: 'rejoindre' });
		expect(rejoindre).toMatch(/<h1[^>]*>Rejoindre la manœuvre<\/h1>/);
		expect(rejoindre).not.toContain('name="raison"');
		expect(rejoindre).toContain('Si un chef accepte, vous l’êtes, et vous êtes noté présent.');
	});

	it('venue du planning : le retour mène au Planning ; une manœuvre introuvable est dite', () => {
		expect(page({ choisie: secourisme, sens: 'quitter', depuis: 'planning' })).toMatch(/href="\/planning"[^>]*>[\s\S]*?Planning/);
		expect(page({ introuvable: true })).toContain('Cette manœuvre est passée ou annulée. Choisissez-en une autre.');
	});
});
