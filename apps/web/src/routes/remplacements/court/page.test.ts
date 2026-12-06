import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data, form } }).body;
const debuts = [
	{ debut: '2026-11-09T19:15', durees: [2, 3] },
	{ debut: '2026-11-09T19:30', durees: [2, 3] },
	{ debut: '2026-11-10T04:00', durees: [2] }
];

describe('Quelques heures', () => {
	it('le début au quart d’heure dans la liste du téléphone, 2 ou 3 h, la phrase récapitulative et l’envoi', () => {
		const html = page({ debuts, durees: [2, 3] });
		expect(html).toContain('2 h ou 3 h de votre astreinte du jour.');
		expect(html).toMatch(/<h1[^>]*>Quelques heures<\/h1>/);
		expect(html).toMatch(/<select[^>]*name="debut"/);
		expect(html).toContain('>19 h 15</option>');
		expect(html).toContain('>4 h, mardi 10 novembre</option>');
		expect(html).toMatch(/name="duree" value="2" checked/);
		expect(html).toContain('3 h');
		expect(html).toContain('Remplacement de 19 h 15 à 21 h 15, ouvert à tous les disponibles.');
		expect(html).toContain('Envoyer la demande');
		expect(html).toContain('peut refuser jusqu’au début');
	});

	it('aucune plage libre aujourd’hui (pas d’astreinte, déjà demandée, trop tard) : le dit, et mène aux jours', () => {
		const html = page({ debuts: [], durees: [2, 3] });
		expect(html).toContain('Aucune plage de 2 h libre aujourd’hui.');
		expect(html).toMatch(/<a[^>]*href="\/remplacements\/demander\?gardes"[^>]*>Choisir des jours/);
		expect(html).not.toContain('Envoyer la demande');
	});

	// Demandé à 21 h 45 : le premier début est 22 h, et la plage finit à minuit. La phrase le dit comme le reste de l'appli (la liste
	// des remplacements, le planning) : un test qui la relit y retrouve la même plage.
	it('le soir, une plage qui finit à minuit se dit « à minuit », comme ailleurs', () => {
		expect(page({ debuts: [{ debut: '2026-11-24T22:00', durees: [2] }], durees: [2, 3] })).toContain('Remplacement de 22 h à minuit, ouvert à tous les disponibles.');
		expect(page({ debuts: [{ debut: '2026-11-24T22:15', durees: [2] }], durees: [2, 3] })).toContain('Remplacement de 22 h 15 à 0 h 15, ouvert à tous les disponibles.');
	});

	it('un refus du socle est dit sur la page', () => {
		expect(page({ debuts, durees: [2, 3] }, { message: 'La plage doit tenir dans votre astreinte du jour.' })).toMatch(/role="alert"[^>]*>La plage doit tenir/);
	});

	it('les durées du centre : 1 et 4 h, la plus courte d’office ; seules celles qui tiennent', () => {
		const html = page({ debuts: [{ debut: '2026-11-09T19:15', durees: [1, 4] }, { debut: '2026-11-10T04:00', durees: [1] }], durees: [1, 4] });
		expect(html).toContain('1 h ou 4 h de votre astreinte du jour.');
		expect(html).toMatch(/name="duree" value="1" checked/);
		expect(html).toContain('value="4"');
		expect(html).toContain('Remplacement de 19 h 15 à 20 h 15, ouvert à tous les disponibles.');
		expect(page({ debuts: [], durees: [3] })).toContain('Aucune plage de 3 h libre aujourd’hui.');
	});

	it('revenu de « À qui ? » : le début, la durée et le mot gardés', () => {
		const html = page({ debuts, durees: [2, 3], debut: '2026-11-09T19:30', duree: 3, mot: 'Réunion' });
		expect(html).toMatch(/value="2026-11-09T19:30"[^>]*selected/);
		expect(html).toMatch(/name="duree" value="3" checked/);
		expect(html).toContain('Réunion</textarea>');
	});

	it('« Choisir à qui l’envoyer » : la même plage, en GET, vers l’étape « À qui ? »', () => {
		const html = page({ debuts, durees: [2, 3] });
		expect(html).toMatch(/<button type="submit" class="secondaire[^"]*" name="etape" value="qui" formmethod="get">(<!---->)?Choisir à qui l’envoyer</);
	});

	it('« À qui ? » : la plage rappelée, « Tout le monde » coché d’office, des cases, l’envoi en POST', () => {
		const chloe = { id: 3, prenom: 'Chloé', nom: 'Petit', equipe: null, aptitudes: ['CA1'], manque: [] };
		const bruno = { id: 2, prenom: 'Bruno', nom: 'Martin', equipe: null, aptitudes: [], manque: ['CA1'] };
		const qui = { debuts, durees: [2, 3], etape: 'qui', plage: { debut: '2026-11-09T19:15', fin: '2026-11-09T21:15' }, duree: 2, candidats: [chloe, bruno], pour: 'tous', choisis: [], recherche: '', mot: 'Réunion', message: null };
		const html = page(qui);
		expect(html).toContain('Votre plage, <strong>de 19 h 15 à 21 h 15</strong>.');
		expect(html).toMatch(/name="pour" value="tous" checked/);
		expect(html).toMatch(/<input type="checkbox" name="pour" value="3"/);
		expect(html).toContain('Seuls les collègues libres sur ces heures sont proposés.');
		expect(html).toMatch(/<form method="GET"[\s\S]*name="debut" value="2026-11-09T19:15"[\s\S]*name="duree" value="2"[\s\S]*name="qui" value="1"/);
		expect(html).toMatch(/<button type="submit" class="principal[^"]*" formmethod="post">(<!---->)?Envoyer la demande</);
		expect(html).toContain('Réunion</textarea>');
		// La règle du court, pas « devra valider ».
		expect(html).toContain('Il lui manque CA1.</strong> Votre chef de garde sera prévenu et pourra refuser jusqu’au début.');
		expect(html).not.toContain('devra valider');
		// Retour et Modifier gardent la plage et le mot.
		expect(html.match(/href="\/remplacements\/court\?debut=2026-11-09T19%3A15&amp;duree=2&amp;mot=R%C3%A9union"/g)).toHaveLength(2);
		const coches = page({ ...qui, pour: null, choisis: [chloe, bruno] });
		expect(coches).toContain('Si l’un d’eux accepte, votre chef de garde est prévenu et peut refuser jusqu’au début.');
		expect(page({ ...qui, pour: chloe, choisis: [] })).toContain('Vous demandez à Chloé Petit de vous remplacer de 19 h 15 à 21 h 15.');
		expect(page({ ...qui, pour: null, choisis: [bruno] })).toContain('Vous demandez à Bruno Martin de vous remplacer de 19 h 15 à 21 h 15.');
		expect(coches).not.toMatch(/name="pour" value="tous" checked/);
	});
});
