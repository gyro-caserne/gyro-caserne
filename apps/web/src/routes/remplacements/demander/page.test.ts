import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';
import { DESSINS, ICONES_ROLES } from '#lib/ui/icones-roles.ts';

const t = (debut: string, fin: string, etat = 'libre') => ({ debut, fin, etat });
const semaine = {
	semaine: '2026-11-06',
	equipeId: 1,
	tranches: [
		t('2026-11-06T18:00', '2026-11-07T06:00', 'passee'),
		t('2026-11-07T06:00', '2026-11-08T06:00'),
		t('2026-11-08T06:00', '2026-11-09T06:00'),
		t('2026-11-09T18:00', '2026-11-10T06:00', 'prise'),
		t('2026-11-10T18:00', '2026-11-11T06:00'),
		t('2026-11-11T18:00', '2026-11-12T06:00'),
		t('2026-11-12T18:00', '2026-11-13T06:00')
	]
};
const autre = { semaine: '2026-12-04', equipeId: 1, tranches: [t('2026-12-04T18:00', '2026-12-05T06:00')] };
const bruno = { id: 2, prenom: 'Bruno', nom: 'Martin', equipe: { nom: 'Équipe 2', couleur: '#1e6fd9' }, aptitudes: ['COD1'], manque: ['CA1'] };
const chloe = { id: 3, prenom: 'Chloé', nom: 'Petit', equipe: { nom: 'Équipe 3', couleur: '#2f9e44' }, aptitudes: ['CA1'], manque: [] };
const nuit = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' };
const base = { choix: false, court: false, manqueMoi: [], mode: 'remplacement', maintenant: '2026-11-07T10:00', etape: 'quand', message: null, semaines: [semaine, autre], semaine: null, choisies: [], candidats: [], echangeables: [], pour: null, choisis: [], avec: null, semainesAvec: [], semaineAvec: null, choisiesAvec: [], recherche: '' };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data: { ...base, ...data }, form } }).body;

describe('Me faire remplacer : le choix', () => {
	const choix = (court: boolean, durees = [2, 3]) => page({ choix: true, court, durees });
	const lignes = (html: string) =>
		html
			.replace(/<!--[\s\S]*?-->/g, '')
			.split('<a class="rangee')
			.slice(1)
			.map((a) => [a.match(/href="([^"]+)"/)?.[1], a.match(/class="titre[^"]*">([^<]+)/)?.[1], a.match(/class="sous[^"]*">([^<]+)/)?.[1], a.match(/<span class="tuile[^"]*" aria-hidden="true"[\s\S]*?<path d="([^"]+)"/)?.[1]]);

	it('d’astreinte aujourd’hui : sept lignes, quelques heures en tête, le créneau après les gardes, puis les demandes au chef', () => {
		const html = choix(true);
		expect(html).toMatch(/<h1[^>]*>Me faire remplacer<\/h1>/);
		expect(lignes(html)).toEqual([
			['/remplacements/court', 'Quelques heures aujourd’hui', '2 h ou 3 h de votre astreinte du jour', DESSINS.horloge],
			['/remplacements/demander?gardes', 'Une ou plusieurs gardes', 'Choisir la semaine, puis les jours', ICONES_ROLES.calendrier],
			['/remplacements/creneau', 'Un créneau', 'Le début et la fin, dans une astreinte à venir', DESSINS.creneau],
			['/remplacements/demander?mode=echange', 'Échanger avec un collègue', 'Sa garde contre la vôtre', DESSINS.remplacer],
			['/remplacements/manoeuvre', 'Échanger ma place à une manœuvre', 'Votre place contre celle d’un collègue', ICONES_ROLES.casque],
			['/remplacements/partir', 'Partir sans remplaçant', 'Personne n’est libre, un chef décide', DESSINS.sortir],
			['/remplacements/manoeuvre/chef', 'Quitter ou rejoindre une manœuvre', 'Un chef décide', ICONES_ROLES.casque]
		]);
		expect(html.match(/class="lignes/g)).toHaveLength(1);
		// Ni étapes, ni phrase d'introduction ; les icônes, à l'encre, sont décoratives : le texte porte le sens.
		expect(html).not.toContain('Étape');
		expect(html).not.toContain('class="phrase');
		expect(html.match(/<span class="tuile[^"]*" aria-hidden="true"/g)).toHaveLength(7);
		expect(html).toMatch(/href="\/remplacements"[^>]*>[\s\S]*?Remplacements/);
	});

	it('« Quelques heures » dit les durées réglées par le centre', () => {
		expect(lignes(choix(true, [1, 2, 4]))[0]).toEqual(['/remplacements/court', 'Quelques heures aujourd’hui', '1 h, 2 h ou 4 h de votre astreinte du jour', DESSINS.horloge]);
	});

	it('pas d’astreinte aujourd’hui : pas de « Quelques heures »', () => {
		const html = choix(false);
		expect(html).not.toContain('/remplacements/court');
		expect(lignes(html).map((l) => l[1])).toEqual(['Une ou plusieurs gardes', 'Un créneau', 'Échanger avec un collègue', 'Échanger ma place à une manœuvre', 'Partir sans remplaçant', 'Quitter ou rejoindre une manœuvre']);
	});
});

describe('Partir sans remplaçant : les gardes', () => {
	it('deux étapes ; à la fin, le motif dans la liste et « Envoyer au chef », sans collègue à prévenir', () => {
		const quand = page({ mode: 'partir' });
		expect(quand).toMatch(/<h1[^>]*>Partir sans remplaçant<\/h1>/);
		expect(quand).toContain('Étape 1 sur 2');
		expect(quand).toMatch(/href="\/remplacements\/partir"[^>]*>[\s\S]*?Partir sans remplaçant/);
		const html = page({ mode: 'partir', etape: 'verifier', semaine, choisies: [nuit] });
		expect(html).toContain('Étape 2 sur 2');
		expect(html).toContain('Vous demandez à partir sans remplaçant');
		expect(html).toContain('Un chef doit accepter. Jusque-là, vous restez prévu.');
		expect(html).toContain('<input type="hidden" name="mode" value="partir"');
		expect(html).toMatch(/<input[^>]*name="raison"[^>]*required/);
		expect(html).toContain('Envoyer au chef');
		expect(html).not.toContain('name="pour"');
		expect(html).not.toContain('Un mot pour');
	});
});

describe('Me faire remplacer : parcours guidé', () => {
	it('étape 1 : « Étape 1 sur 3 », les semaines en cartes ; aucune bande avant le choix', () => {
		const html = page({});
		expect(html).toContain('Étape 1 sur 3');
		expect(html).toContain('Semaine du 6 – 13 nov.');
		expect(html).toMatch(/href="\?semaine=2026-12-04"[^>]*data-sveltekit-reset="false"/);
		expect(html).not.toContain('type="checkbox"');
		// Le parcours des gardes : son titre, ses trois étapes, le retour au choix ; plus de lien caché vers un autre parcours.
		expect(html).toMatch(/<h1[^>]*>Une ou plusieurs gardes<\/h1>/);
		expect(html).toContain('Trois étapes : quand, à qui');
		expect(html).toMatch(/href="\/remplacements\/demander"[^>]*>[\s\S]*?Me faire remplacer/);
		expect(html).not.toContain('Plutôt');
		expect(html).not.toContain('/remplacements/court');
	});

	it('étape 1, semaine choisie : la bande de 7 jours avec la plage ; passée et déjà demandée inactives, raison écrite ; raccourcis', () => {
		const html = page({ semaine, choisies: [semaine.tranches[1]], maintenant: '2026-11-10T10:00' });
		expect(html.match(/type="checkbox"/g)).toHaveLength(7);
		expect(html.match(/disabled/g)).toHaveLength(2);
		expect(html).toContain('Passée');
		expect(html).toContain('Déjà demandée');
		expect(html).toContain('18 h – 6 h');
		expect(html).toContain('24 h');
		expect(html).toMatch(/value="2026-11-07T06:00\|2026-11-08T06:00" checked/);
		for (const r of ['Ce soir', 'Le week-end', 'Toute la semaine']) expect(html).toContain(`>${r}</a>`);
		expect(html).toMatch(/<button type="submit" name="etape" value="qui"[^>]*>Continuer</);
	});

	it('étape 2 : « Tout le monde » avec le nombre de prévenus, ou un collègue libre : visage, équipe, aptitudes, avertissement', () => {
		const html = page({ etape: 'qui', semaine, choisies: [nuit], candidats: [chloe, bruno] });
		expect(html).toContain('Étape 2 sur 3');
		expect(html).toContain('Vos périodes : <strong>la nuit du lundi 9 novembre (18 h – 6 h)</strong>');
		expect(html).toContain('2 collègues disponibles prévenus');
		expect(html).toMatch(/name="pour" value="tous" checked/);
		expect(html).toContain('Équipe 3 (CA1)');
		expect(html).toContain('Il lui manque CA1.</strong> Votre chef de garde devra valider.');
		expect(html).toContain('Chercher un collègue');
		expect(html).toMatch(/href="\?semaine=2026-11-06&amp;p=[^"]*"[^>]*>Retour</);
	});

	it('étape 2 : des cases à cocher, le raccourci des aptitudes, le nombre coché annoncé', () => {
		const html = page({ etape: 'qui', semaine, choisies: [nuit], candidats: [chloe, bruno] });
		expect(html).toContain('Ou des collègues précis');
		expect(html).toMatch(/<input type="checkbox" name="pour" value="3"/);
		expect(html).not.toMatch(/<input type="radio" name="pour" value="3"/);
		expect(html).toMatch(/<button type="submit" class="secondaire[^"]*" name="cocher" value="aptes">(<!---->)?Cocher ceux qui ont mes aptitudes</);
		expect(html).toMatch(/aria-live="polite">Tout le monde sera prévenu\.</);
		const coches = page({ etape: 'qui', semaine, choisies: [nuit], candidats: [chloe, bruno], choisis: [chloe, bruno] });
		expect(coches).toMatch(/<input type="checkbox" name="pour" value="3" checked/);
		expect(coches).toMatch(/<input type="checkbox" name="pour" value="2" checked/);
		expect(coches).not.toMatch(/name="pour" value="tous" checked/);
		expect(coches).toMatch(/aria-live="polite">2 collègues cochés\.</);
		// Sans JavaScript, Entrée dans la recherche envoie la loupe : elle vient avant le raccourci.
		expect(html.indexOf('class="loupe')).toBeLessThan(html.indexOf('value="aptes"'));
		expect(html).toContain('Pour prévenir tout le monde, décochez les collègues. Une case cochée l’emporte.');
		// Le plafond, dit dès qu'il est atteint.
		const cinquante = Array.from({ length: 50 }, (_, i) => ({ ...chloe, id: 100 + i }));
		expect(page({ etape: 'qui', semaine, choisies: [nuit], candidats: cinquante, choisis: cinquante })).toContain('50 collègues cochés, le plus possible. Pour en prévenir davantage, choisissez « Tout le monde ».');
		// Personne à qui rien ne manque : pas de raccourci.
		expect(page({ etape: 'qui', semaine, choisies: [nuit], candidats: [bruno] })).not.toContain('Cocher ceux qui ont mes aptitudes');
	});

	it('étape 3, des collègues cochés : leurs noms, le premier qui accepte, le chef si une aptitude manque ; chacun envoyé', () => {
		const html = page({ etape: 'verifier', semaine, choisies: [nuit], candidats: [chloe, bruno], choisis: [chloe, bruno] });
		expect(html).toContain('Vous demandez à 2 collègues de vous remplacer la nuit du lundi 9 novembre (18 h – 6 h).');
		expect(html).toContain('Chloé Petit et Bruno Martin. Le premier qui accepte vous remplace.');
		expect(html).toContain('Il manque une de vos aptitudes contrôlées à Bruno Martin. Si l’un d’eux accepte, votre chef de garde devra valider.');
		expect(html).toMatch(/<form method="POST"[\s\S]*name="pour" value="3"[\s\S]*name="pour" value="2"[\s\S]*Envoyer la demande/);
		expect(html).not.toContain('name="pour" value="tous"');
		expect(html).toContain('Un mot pour vos collègues');
	});

	it('étape 3 : la phrase récapitulative, un mot facultatif, Envoyer (en POST, sans JavaScript)', () => {
		const html = page({ etape: 'verifier', semaine, choisies: [nuit], candidats: [chloe, bruno], pour: 'tous' });
		expect(html).toContain('Étape 3 sur 3');
		expect(html).toContain('Vous demandez à être remplacé la nuit du lundi 9 novembre (18 h – 6 h).');
		expect(html).toContain('2 collègues disponibles sont prévenus.');
		expect(html).toContain('Votre chef de garde sera informé dès qu’un collègue accepte.');
		expect(html).toMatch(/<form method="POST"[\s\S]*name="periode" value="2026-11-09T18:00\|2026-11-10T06:00"[\s\S]*name="pour" value="tous"[\s\S]*Envoyer la demande/);
	});

	it('étape 3, un collègue précis à qui il manque une aptitude : il doit accepter, le chef devra valider', () => {
		const html = page({ etape: 'verifier', semaine, choisies: [nuit], candidats: [bruno], pour: bruno });
		expect(html).toContain('Vous demandez à Bruno Martin de vous remplacer la nuit du lundi 9 novembre (18 h – 6 h).');
		expect(html).toContain('Bruno doit accepter.');
		expect(html).toContain('Il lui manque CA1. Votre chef de garde devra valider.');
		expect(html).toContain('name="pour" value="2"');
	});

	it('échange : quatre étapes, le récapitulatif dit ce que chacun donne', () => {
		const siennes = [{ debut: '2026-11-14T06:00', fin: '2026-11-15T06:00' }];
		const html = page({ mode: 'echange', etape: 'verifier', semaine, choisies: [nuit], avec: chloe, echangeables: [chloe], choisiesAvec: siennes });
		expect(html).toContain('Étape 4 sur 4');
		expect(html).toContain('Vous proposez à Chloé Petit d’échanger. Vous lui donnez la nuit du lundi 9 novembre (18 h – 6 h), et Chloé vous donne la garde de 24 h du samedi 14 novembre.');
		expect(html).toMatch(/name="periodeCible" value="2026-11-14T06:00\|2026-11-15T06:00"/);
		expect(html).toContain('Proposer l’échange');
		expect(html).toMatch(/<h1[^>]*>Échanger avec un collègue<\/h1>/);
		expect(html).not.toContain('Trois étapes');
		expect(html).not.toContain('Plutôt');
		expect(html).toMatch(/href="\/remplacements\/demander"[^>]*>[\s\S]*?Me faire remplacer/);
	});

	it('les liens du parcours ne retombent jamais sur le choix (adresse sans paramètre)', () => {
		const html = page({ etape: 'qui', semaine: null, choisies: [] });
		expect(html).not.toMatch(/href="\?"/);
		expect(html).toContain('href="?gardes"');
	});

	it('sans astreinte à venir : un vide qui mène au planning', () => {
		expect(page({ semaines: [] })).toContain('Aucune astreinte à venir.');
	});

	it('ouverte à tous sans aucun collègue libre : le dit franchement, pas d’envoi', () => {
		const html = page({ etape: 'verifier', semaine, choisies: [nuit], candidats: [], pour: 'tous' });
		expect(html).toContain('Personne ne recevrait la demande');
		expect(html).toContain('Prévenez directement votre chef de garde.');
		expect(html).not.toContain('Envoyer la demande');
	});

	it('échange : l’aptitude qui me manque pour ses périodes est dite aussi', () => {
		const siennes = [{ debut: '2026-11-14T06:00', fin: '2026-11-15T06:00' }];
		const html = page({ mode: 'echange', etape: 'verifier', semaine, choisies: [nuit], avec: { ...chloe, manque: [] }, echangeables: [chloe], choisiesAvec: siennes, manqueMoi: ['CA1'] });
		expect(html).toContain('Il vous manque CA1 pour ses périodes. Votre chef de garde devra valider.');
	});

	it('le nom lu de chaque jour est le texte montré', () => {
		const html = page({ semaine });
		expect(html).toMatch(/<span class="nom-jour[^"]*">lundi<\/span>/);
		expect(html).not.toMatch(/<span class="texte[^"]*" aria-hidden/);
	});
});
