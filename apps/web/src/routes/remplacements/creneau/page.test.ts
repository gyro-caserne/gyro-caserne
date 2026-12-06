import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

const bruno = { id: 2, prenom: 'Bruno', nom: 'Martin', equipe: { nom: 'Équipe 2', couleur: '#1e6fd9' }, aptitudes: ['COD1'], manque: ['CA1'] };
const chloe = { id: 3, prenom: 'Chloé', nom: 'Petit', equipe: { nom: 'Équipe 3', couleur: '#2f9e44' }, aptitudes: ['CA1'], manque: [] };
const creneau = { debut: '2026-12-01T20:10', fin: '2026-12-01T22:40' };
const base = { maintenant: '2026-11-28T10:00', etape: 'quand', message: null, debut: '', fin: '', creneau: null, candidats: [], pour: null, choisis: [], recherche: '' };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data: { ...base, ...data }, form } }).body;

describe('Un créneau', () => {
	it('quand : le début et la fin, au sélecteur du téléphone, et les règles en une phrase', () => {
		const html = page({});
		expect(html).toMatch(/<h1[^>]*>Un créneau<\/h1>/);
		expect(html).toContain('Étape 1 sur 3');
		expect(html).toMatch(/<label for="debut"[^>]*>Début<\/label>[\s\S]*?<input[^>]*id="debut"[^>]*>/);
		expect(html).toMatch(/<input[^>]*name="debut"[^>]*type="datetime-local"[^>]*required/);
		expect(html).toMatch(/<label for="fin"[^>]*>Fin<\/label>/);
		expect(html).toMatch(/<input[^>]*name="fin"[^>]*type="datetime-local"[^>]*required/);
		expect(html).toContain('Au moins 1 h avant son début, dans vos astreintes.');
		expect(html).not.toContain('aria-invalid');
		expect(html).toMatch(/<form method="GET"/);
		expect(html).toMatch(/name="etape" value="qui"[^>]*>[\s\S]*?Continuer/);
		expect(html).toMatch(/href="\/remplacements\/demander"[\s\S]*?Me faire remplacer/);
	});

	it('un refus : Début et Fin marqués en erreur, reliés à la règle et au message, le créneau saisi gardé', () => {
		const message = 'Le créneau doit finir mardi 2 décembre à 6 h au plus tard.';
		const html = page({ message, debut: '2026-12-01T20:00', fin: '2026-12-02T08:00' });
		for (const id of ['debut', 'fin']) {
			const champ = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))![0];
			expect(champ).toContain('aria-invalid="true"');
			expect(champ).toContain(`aria-describedby="${id}-aide ${id}-erreur"`);
			expect(html).toMatch(new RegExp(`<p id="${id}-erreur"[^>]*>${message}</p>`));
		}
		expect(html).toMatch(/<p id="debut-aide"[^>]*>Au moins 1 h avant son début, dans vos astreintes\.<\/p>/);
		expect(html).toMatch(/<p id="fin-aide"[^>]*>Au moins 1 h après le début\. Deux astreintes qui se suivent comptent, pas un trou entre elles\.<\/p>/);
		// Le message n'est pas répété en tête.
		expect(html.match(new RegExp(message.replace('.', '\\.'), 'g'))).toHaveLength(2);
		expect(html).toContain('value="2026-12-01T20:00"');
		expect(html).toContain('value="2026-12-02T08:00"');
	});

	it('à qui : le créneau rappelé, « Tout le monde » ou un collègue libre sur ce créneau', () => {
		const html = page({ etape: 'qui', creneau, debut: creneau.debut, fin: creneau.fin, candidats: [chloe, bruno] });
		expect(html).toContain('Votre créneau, <strong>mardi 1er décembre, de 20 h 10 à 22 h 40</strong>.');
		expect(html).toContain('Tout le monde');
		expect(html).toContain('Seuls les collègues libres sur ce créneau sont proposés.');
		expect(html).toContain('Il lui manque CA1.');
		expect(html).toContain('<input type="hidden" name="debut" value="2026-12-01T20:10"');
	});

	it('vérifier : ouverte à tous, ou à un collègue à qui il manque une aptitude (le chef valide avant)', () => {
		const tous = page({ etape: 'verifier', creneau, pour: 'tous', candidats: [chloe, bruno] });
		expect(tous).toContain('Vous demandez à être remplacé mardi 1er décembre, de 20 h 10 à 22 h 40.');
		expect(tous).toContain('2 collègues disponibles sont prévenus.');
		expect(tous).toMatch(/<form method="POST"/);
		expect(tous).toMatch(/<button type="submit"[^>]*>[\s\S]*?Envoyer la demande/);
		const cible = page({ etape: 'verifier', creneau, pour: bruno, candidats: [chloe, bruno] });
		expect(cible).toContain('Vous demandez à Bruno Martin de vous remplacer mardi 1er décembre, de 20 h 10 à 22 h 40.');
		expect(cible).toContain('Il lui manque CA1. Votre chef de garde devra valider.');
		expect(cible).toContain('<input type="hidden" name="pour" value="2"');
	});

	it('à des collègues cochés : des cases, puis leurs noms et chacun envoyé', () => {
		expect(page({ etape: 'qui', creneau, debut: creneau.debut, fin: creneau.fin, candidats: [chloe, bruno] })).toMatch(/<input type="checkbox" name="pour" value="2"/);
		const html = page({ etape: 'verifier', creneau, choisis: [chloe, bruno], candidats: [chloe, bruno] });
		expect(html).toContain('Vous demandez à 2 collègues de vous remplacer mardi 1er décembre, de 20 h 10 à 22 h 40.');
		expect(html).toMatch(/<form method="POST"[\s\S]*name="pour" value="3"[\s\S]*name="pour" value="2"[\s\S]*Envoyer la demande/);
		expect(html).not.toContain('name="pour" value="tous"');
	});

	it('personne de libre : rien à envoyer, le chef de garde à prévenir', () => {
		const html = page({ etape: 'verifier', creneau, pour: 'tous', candidats: [] });
		expect(html).toContain('Personne ne recevrait la demande.');
		expect(html).not.toContain('Envoyer la demande');
	});
});
