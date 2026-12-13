import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { VueDemande } from '@gyro-caserne/socle';

vi.mock('$app/forms', () => ({ enhance: () => ({}) }));
const { default: Page } = await import('./+page.svelte');

const gestes = { accepter: false, prendrePartie: false, refuser: false, ouvrir: false, annuler: true, desister: false, valider: false, refuserApresCoup: false, partir: false, revenir: false };
const bruno = { id: 2, prenom: 'Bruno', nom: 'Test' };
const demande = (v: Partial<VueDemande> = {}) =>
	({
		id: 7,
		genre: 'remplacement',
		etat: 'attente',
		demandeur: { id: 1, prenom: 'Alice', nom: 'Test' },
		cible: null,
		choisis: [],
		remplacant: null,
		periodes: [{ debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' }],
		periodesCible: [],
		manoeuvre: null,
		manoeuvreCible: null,
		texte: 'nuit du lundi 9 novembre',
		mot: null,
		motif: null,
		manque: [],
		creeLe: '2026-11-01T10:00',
		debut: '2026-11-09T18:00',
		fin: '2026-11-10T06:00',
		ouverte: true,
		court: false,
		creneau: false,
		moi: 'demandeur',
		manquePourMoi: [],
		gestes,
		...v
	}) as VueDemande;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ordonne = (html: string, ...morceaux: string[]) => {
	const places = morceaux.map((m) => html.indexOf(m));
	for (const [i, m] of morceaux.entries()) expect(places[i], m).toBeGreaterThan(i === 0 ? -1 : places[i - 1]!);
};
const page = (data: Record<string, unknown>) => render(Page as any, { props: { data: { disponibles: [], recue: 3, valideurs: [], envoyee: false, ...data }, form: null } }).body;

describe('page d’une demande', () => {
	it('demande au chef : le motif et la précision, « Accepter » et « Refuser la demande » pour le chef, qui peut répondre', () => {
		const v = demande({ auChef: 'partir', raison: 'Malade', mot: 'Grippe', etat: 'a_valider', ouverte: false, moi: 'valideur', gestes: { ...gestes, annuler: false, valider: true } });
		const html = page({ demande: v, valideurs: [{ id: 3, prenom: 'Elodie', nom: 'Test' }, { id: 4, prenom: 'Chef', nom: 'Test' }] });
		expect(html).toMatch(/<h1[^>]*>Demande au chef<\/h1>/);
		expect(html).toContain('Alice Test part sans remplaçant');
		expect(html).toContain('Motif : Malade');
		expect(html).toContain('« Grippe »');
		expect(html).toContain('Le premier chef qui répond tranche.');
		expect(html).toMatch(/<button type="submit" class="bouton principal[^"]*">Accepter/);
		expect(html).toContain('Un mot pour Alice (facultatif)');
		expect(html).toContain('Refuser la demande');
		expect(html).toContain('Peuvent répondre : Elodie Test, Chef Test.');
		expect(html).not.toContain('Disponibles');
		// L'agent : envoyée, il peut l'annuler.
		const agent = page({ demande: demande({ auChef: 'partir', raison: 'Malade', etat: 'a_valider', ouverte: false }), envoyee: true });
		expect(agent).toContain('Demande envoyée. Vous serez prévenu de la réponse du chef.');
		expect(agent).toContain('Un chef doit répondre. Jusque-là, vous restez prévu.');
		expect(agent).toContain('Annuler la demande');
	});

	it('un départ accordé : « Je reviens finalement » ; revenu, la frise le dit, sans « Réponse du chef »', () => {
		const accorde = page({ demande: demande({ auChef: 'partir', raison: 'Malade', etat: 'conclue', ouverte: false, gestes: { ...gestes, annuler: false, revenir: true } }) });
		expect(accorde).toMatch(/<button type="submit" class="bouton principal[^"]*">Je reviens finalement/);
		const revenu = page({ demande: demande({ auChef: 'partir', raison: 'Malade', etat: 'annulee', motif: 'Revenu finalement', ouverte: false, gestes: { ...gestes, annuler: false } }) });
		expect(revenu).toContain('Revenu finalement');
		expect(revenu).not.toContain('Réponse du chef');
		expect(revenu).not.toContain('Je reviens finalement');
	});

	it('une demande restée sans preneur : « Partir sans remplaçant » mène au motif', () => {
		const html = page({ demande: demande({ gestes: { ...gestes, partir: true } }) });
		expect(html).toMatch(/<a class="bouton secondaire[^"]*" href="\/remplacements\/7\/partir">Partir sans remplaçant/);
	});

	it('à des collègues cochés : le demandeur les voit, qui a refusé, et « Ouvrir à tous » bien en vue', () => {
		const chloe = { id: 3, prenom: 'Chloé', nom: 'Petit' };
		const v = demande({ ouverte: false, choisis: [bruno, chloe], gestes: { ...gestes, ouvrir: true } });
		const html = page({ demande: v, refuses: [2], autresLibres: 4 });
		expect(html).toContain('Demandé à 2 collègues');
		expect(html).toMatch(/<button type="submit" class="bouton principal[^"]*">Ouvrir à tous/);
		expect(html).toMatch(/Collègues choisis <span class="compte[^"]*">2<\/span>/);
		expect(html).toMatch(/Bruno Test(<!--[^>]*-->)*<span class="doux[^"]*"> a refusé<\/span>/);
		expect(html).not.toMatch(/Chloé Petit(<!--[^>]*-->)*<span class="doux/);
		expect(html).toContain('Personne d’autre ne la voit. 4 autres collègues sont libres. « Ouvrir à tous » les prévient en même temps.');
		expect(html).not.toContain('Disponibles');
		ordonne(html, 'Ouvrir à tous', 'Collègues choisis');
		// Ouverte à tous ensuite : plus de liste des cochés.
		expect(page({ demande: demande({ choisis: [bruno, chloe] }), refuses: [], autresLibres: 0 })).not.toContain('Collègues choisis');
	});


	it('partagée : la barre et le texte disent qui prend quoi et ce qui reste ; pour un destinataire, prendre une partie', () => {
		const partage = {
			demandees: [{ debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' }],
			parties: [{ id: 9, periodes: [{ debut: '2026-11-09T18:00', fin: '2026-11-09T23:00' }], prenom: 'Marc', nom: 'Petit', etat: 'conclue' as const }],
			reste: [{ debut: '2026-11-09T23:00', fin: '2026-11-10T06:00' }],
			libresPourMoi: [{ debut: '2026-11-09T23:00', fin: '2026-11-10T06:00' }]
		};
		const html = page({ demande: demande({ moi: 'destinataire', partage, origineId: null, gestes: { ...gestes, annuler: false, accepter: true, refuser: true, prendrePartie: true } }) });
		expect(html).toContain('Nuit du lundi 9 novembre, de 18 h à 6 h');
		expect(html).toMatch(/Marc Petit<\/span><span class="heures[^"]*">de 18 h à 23 h/);
		expect(html).toMatch(/Reste à pourvoir<\/span><span class="heures[^"]*">de 23 h à 6 h/);
		// « Une partie » sur la ligne d'Accepter et Refuser ; le choix juste dessous, replié, avant « Qui prend quoi ».
		ordonne(html, 'action="?/accepter"', '>Une partie<', 'action="?/refuser"', 'id="partie"', 'Qui prend quoi');
		expect(html).toMatch(/<a class="bouton secondaire[^"]*" href="\/remplacements\/7\?partie#partie">Une partie</);
		expect(html).toMatch(/<div class="choix-partie[^"]*" id="partie" hidden/);
		expect(html).not.toContain('Une partie seulement');
		// Venu du lien « Une partie » de la liste : déplié.
		expect(page({ demande: demande({ moi: 'destinataire', partage, origineId: null, gestes: { ...gestes, annuler: false, accepter: true, prendrePartie: true } }), partie: true })).toMatch(/<div class="choix-partie[^"]*" id="partie">/);
		expect(html).toMatch(/role="slider"[^>]*aria-label="Début"[^>]*aria-valuetext="23 h"/);
		expect(html).toMatch(/role="slider"[^>]*aria-label="Fin"[^>]*aria-valuetext="6 h"/);
		// Chaque poignée est bornée par l'autre : le début s'arrête une minute avant la fin, et inversement.
		expect(html).toMatch(/aria-label="Début" aria-valuemin="0" aria-valuemax="419"/);
		expect(html).toMatch(/aria-label="Fin" aria-valuemin="1" aria-valuemax="420"/);
		expect(html).toContain('Tout le reste');
		expect(html).toContain('Jusqu’à 3 h');
		expect(html).toContain('À partir de 3 h');
		expect(html).toContain('Prendre de 23 h à 6 h');
		expect(html).toContain('name="debut"');
		// Libre sur une partie seulement : pas de « Tout », la partie est ouverte d'emblée.
		const seulement = page({ demande: demande({ moi: 'destinataire', partage, origineId: null, gestes: { ...gestes, annuler: false, prendrePartie: true } }) });
		expect(seulement).toMatch(/<a class="bouton principal[^"]*" href="\/remplacements\/7\?partie#partie">Une partie</);
		expect(seulement).toMatch(/<div class="choix-partie[^"]*" id="partie">/);
		expect(seulement).not.toContain('<details');
	});

	it('avec JavaScript, « Une partie » devient un bouton qui déplie le choix sur place', () => {
		const carte = readFileSync(new URL('../../../lib/remplacements/CarteDemande.svelte', import.meta.url), 'utf8');
		expect(carte).toMatch(/<button type="button" class="bouton [^"]*"[^>]*aria-expanded=\{ouverte \? 'true' : 'false'\} aria-controls="partie" onclick=\{\(\) => \(ouverte = !ouverte\)\}>Une partie/);
	});

	it('d’une demande à l’autre, la carte repart de zéro : le choix d’une partie suit la demande affichée', () => {
		const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
		expect(source).toMatch(/\{#key v\.id\}\s*<CarteDemande [\s\S]*?<\/CarteDemande>\s*\{\/key\}/);
	});

	it('une partie prise : le lien vers toute la demande', () => {
		const html = page({ demande: demande({ etat: 'conclue', remplacant: bruno, creneau: true, origineId: 3, partage: null, moi: 'remplacant', gestes: { ...gestes, annuler: false } }) });
		expect(html).toContain('href="/remplacements/3"');
		expect(html).toContain('Voir toute la demande');
	});

	it('juste envoyée : le dit ; la frise montre où elle en est ; les gestes possibles', () => {
		const html = page({ demande: demande(), envoyee: true });
		expect(html).toContain('Demande envoyée.');
		expect(html).toMatch(/Envoyée<span class="masque[^"]*"> : fait/);
		expect(html).toMatch(/aria-current="step"[\s\S]*?En attente d’un collègue/);
		expect(html).toContain('Annuler la demande');
	});

	it('conclue : frise complète et rappel de l’appli du SDIS', () => {
		const html = page({ demande: demande({ etat: 'conclue', remplacant: bruno, gestes: { ...gestes, annuler: false } }) });
		expect(html).toContain('Acceptée par Bruno Test');
		expect(html).toMatch(/Conclue<span class="masque[^"]*"> : fait/);
		expect(html).toContain('mettez à jour votre disponibilité dans l’appli du SDIS');
	});

	describe('les disponibles, groupés', () => {
		const agent = (id: number, prenom: string, aptitudes: boolean) => ({ id, prenom, nom: 'Test', aptitudes });
		const PHRASE_OK = 'Rien ne leur manque.';
		const PHRASE_CHEF = 'Il leur manque une de vos aptitudes contrôlées.';
		const nb = (html: string, texte: string) => html.split(texte).length - 1;

		it('« Sans validation » puis « À faire valider par le chef », la phrase une seule fois, les nombres venus des données', () => {
			const html = page({ demande: demande(), disponibles: [agent(1, 'Ana', true), agent(2, 'Bob', true), agent(3, 'Cléa', true), agent(4, 'Dan', false)] });
			expect(html).toMatch(/Disponibles[\s\S]*?<span class="compte[^"]*">4<[\s\S]*?Sans validation[\s\S]*?<span class="compte[^"]*">3<[\s\S]*?À faire valider par le chef[\s\S]*?<span class="compte[^"]*">1</);
			expect(nb(html, PHRASE_OK)).toBe(1);
			expect(nb(html, PHRASE_CHEF)).toBe(1);
			expect(html).toMatch(/Ana Test[\s\S]*?Cléa Test[\s\S]*?Il leur manque[\s\S]*?Dan Test/);
		});

		it('un groupe vide n’apparaît pas', () => {
			const html = page({ demande: demande(), disponibles: [agent(4, 'Dan', false)] });
			expect(html).not.toContain('Sans validation');
			expect(html).toContain('À faire valider par le chef');
		});

		it('personne de disponible : dit une fois', () => {
			const html = page({ demande: demande(), disponibles: [] });
			expect(html).toContain('Personne n’est disponible sur ces périodes pour le moment.');
			expect(html).not.toContain('Sans validation');
		});
	});

	it('« Demande envoyée » n’est dit qu’au demandeur', () => {
		expect(page({ demande: demande({ moi: 'destinataire' }), envoyee: true })).not.toContain('Demande envoyée.');
	});

	it('remplacement court conclu : le refus du remplaçant, grave et à confirmer, dit ce qui arrive', () => {
		const court = { court: true, periodes: [{ debut: '2026-11-09T20:00', fin: '2026-11-09T22:00' }], texte: 'lundi 9 novembre, de 20 h à 22 h', debut: '2026-11-09T20:00', fin: '2026-11-09T22:00' };
		const html = page({ demande: demande({ ...court, etat: 'conclue', remplacant: bruno, manque: ['CA1'], gestes: { ...gestes, annuler: false, refuserApresCoup: true } }) });
		expect(html).toContain('Remplacement court');
		expect(html).toMatch(/<details class="plus[^"]*"><summary class="bouton secondaire[^"]*">Refuser ce remplaçant/);
		expect(html).toContain('Vous restez d’astreinte lundi 9 novembre, de 20 h à 22 h. Bruno est prévenu ; la demande ne repart pas.');
		expect(html).toMatch(/name="confirmation" value="oui"[\s\S]*?class="bouton danger[^"]*">Oui, refuser ce remplaçant/);
		expect(html).toContain('Il manque CA1 au remplaçant. Le chef de garde peut refuser jusqu’au début.');
		expect(html).not.toContain('Validée par le chef');
		// Refusé : la frise dit par qui, une seule fois.
		const refuse = page({ demande: demande({ ...court, etat: 'annulee', remplacant: bruno, motif: 'Refusé par le demandeur', gestes: { ...gestes, annuler: false } }) });
		expect(refuse.match(/Refusé par le demandeur/g)).toHaveLength(1);
		expect(refuse).not.toContain('Refuser ce remplaçant');
	});

	it('remplacement court ouvert : ceux à qui une aptitude manque, le chef pourra refuser', () => {
		const html = page({ demande: demande({ court: true }), disponibles: [{ id: 3, prenom: 'Chloé', nom: 'Test', aptitudes: false }] });
		expect(html).toContain('Le chef de garde sera prévenu');
		expect(html).not.toContain('À faire valider par le chef');
	});

	describe('demande tranchée, vue par un ancien destinataire', () => {
		const reduite = (r: Record<string, unknown>) => render(Page as any, { props: { data: { reduite: { id: 7, demandeur: null, texte: 'nuit du lundi 9 novembre', ...r } }, form: null } }).body; // eslint-disable-line @typescript-eslint/no-explicit-any

		it('l’issue et la période, le seul retour de l’en-tête ; ni erreur ni Gyro', () => {
			const html = reduite({ issue: 'annulee', demandeur: { id: 1, prenom: 'Julie', nom: 'Martin' } });
			expect(html).toContain('Julie Martin a annulé sa demande.');
			expect(html).toContain('Nuit du lundi 9 novembre');
			expect(html.match(/href="\/remplacements"/g)).toHaveLength(1);
			expect(html).not.toContain('Voir les remplacements');
			expect(html).not.toMatch(/Réessayer|role="alert"|class="gyro/);
		});

		it('chaque issue a sa phrase, sans nommer le remplaçant', () => {
			expect(reduite({ issue: 'prise' })).toContain('Un collègue a déjà pris ce remplacement.');
			expect(reduite({ issue: 'expiree' })).toContain('Cette demande a expiré.');
			expect(reduite({ issue: 'close' })).toContain('Cette demande n’est plus ouverte.');
		});
	});
});
