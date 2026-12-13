import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

const nuit = { debut: '2026-12-03T18:00', fin: '2026-12-04T06:00', equipe: 'Équipe 4', arme: false, manque: ['ca1'], miens: [] };
const samedi = { debut: '2026-12-05T06:00', fin: '2026-12-06T06:00', equipe: 'Équipe 1', arme: true, manque: [], miens: [{ id: 4, debut: '2026-12-05T08:00', fin: '2026-12-05T10:00' }] };
const base = { maintenant: '2026-12-03T10:00', gardes: [nuit, samedi], durees: [2, 3], choisie: null, debuts: [] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data: { ...base, ...data }, form } }).body;
const texte = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('Rejoindre une garde', () => {
	it('les gardes de toutes les équipes : l’équipe, les heures, l’état et mes renforts ; chacune mène à son choix de durée', () => {
		const html = page({});
		expect(html).toMatch(/<h1[^>]*>Rejoindre une garde<\/h1>/);
		expect(texte(html)).toContain('Nuit du jeudi 3 décembre');
		expect(texte(html)).toContain('Équipe 4, de 18 h à 6 h');
		expect(texte(html)).toContain('Il manque un CA 1 agrès');
		expect(texte(html)).toContain('Armée');
		expect(texte(html)).toContain('Vous y venez en renfort, de 8 h à 10 h');
		expect(html).toContain('href="/remplacements/rejoindre?garde=2026-12-03T18:00"');
		expect(html).not.toMatch(/·|—/);
	});

	it('la garde choisie : toute la garde, quelques heures (début au quart d’heure, durées du centre) ou un créneau', () => {
		const html = page({ choisie: nuit, debuts: ['2026-12-03T18:00', '2026-12-03T18:15', '2026-12-04T00:00'] });
		expect(texte(html)).toContain('Toute la garde');
		expect(html).toMatch(/name="debut" value="2026-12-03T18:00"[\s\S]*?name="fin" value="2026-12-04T06:00"[\s\S]*?Rejoindre toute la garde/);
		expect(html).toMatch(/<option value="2026-12-04T00:00"[^>]*>0 h, vendredi 4 décembre<\/option>/);
		expect(html).toMatch(/name="heures"[^>]*value="3"/);
		expect(html).toMatch(/<input[^>]*name="debut"[^>]*type="datetime-local"[^>]*required/);
		expect(html).toMatch(/<input[^>]*name="fin"[^>]*type="datetime-local"[^>]*required/);
		expect(html.match(/action="\?garde=2026-12-03T18:00&amp;\/rejoindre"/g)).toHaveLength(3);
		expect(html).toContain('href="/remplacements/rejoindre"');
	});

	it('une garde commencée : plus de « toute la garde » ; un refus dit en tête', () => {
		const html = page({ choisie: nuit, maintenant: '2026-12-03T19:00', debuts: ['2026-12-03T19:15'] }, { message: 'Vous êtes en vacances ce jour-là.' });
		expect(html).not.toContain('Rejoindre toute la garde');
		expect(html).toMatch(/role="alert"[^>]*>Vous êtes en vacances ce jour-là\.<\/p>/);
	});

	it('sans garde : le dit, sans Gyro (écran d’urgence)', () => {
		const html = page({ gardes: [] });
		expect(texte(html)).toContain('Aucune garde dans les 7 prochains jours.');
		expect(html).not.toContain('gyro');
	});
});
