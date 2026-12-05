import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import centre from '$centre';
import { calculerAnnee } from '@gyro-caserne/socle';
import Page from './+page.svelte';

const equipes = [
	{ id: 1, numero: 1, nom: 'Équipe 1', couleur: '#d4a017' },
	{ id: 2, numero: 2, nom: 'Équipe 2', couleur: '#c2185b' },
	{ id: 3, numero: 3, nom: 'Équipe 3', couleur: '#1565c0' },
	{ id: 4, numero: 4, nom: 'Équipe 4', couleur: '#2e7d32' }
];
const semaines = calculerAnnee(2026, centre.astreinte, [1, 2, 3, 4], new Map()).map((s, i) => ({ debut: s.debut, numero: s.numero, equipeId: s.equipeId, changee: i === 1 }));
const publiee = {
	publiee: true,
	annee: 2026,
	aujourdhui: '2026-12-04',
	equipes,
	semaines,
	fetes: [
		{ nom: 'Sainte-Barbe', debut: '2026-12-05T18:00', fin: '2026-12-06T02:00', equipeId: 2 },
		{ nom: 'Garde de Noël', debut: '2026-12-25T12:00', fin: null, equipeId: 3 }
	],
	manoeuvres: [
		{ debut: '2026-03-08T08:30', theme: 'Feux de forêt', convoques: [4, 1] },
		{ debut: '2026-06-14T08:30', theme: 'Secours routier', convoques: 'tous' }
	]
};
const page = (data: Record<string, unknown>) =>
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	render(Page as any, { props: { data: { format: 'a4', ...data } } }).body.replace(/<!--[^>]*-->/g, '');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tete = (data: Record<string, unknown>) => render(Page as any, { props: { data: { format: 'a4', ...data } } }).head;
const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');

describe('imprimer l’année', () => {
	it('en tête : l’année, le centre, la date d’impression, la légende des équipes, numéro écrit', () => {
		const html = page(publiee);
		expect(html).toMatch(/<h1[^>]*>Planning 2026<\/h1>/);
		expect(html).toContain(centre.nom);
		expect(html).toContain('Imprimé le vendredi 4 décembre 2026');
		expect(html).toMatch(/<ul class="impression-legende[^"]*"[^>]*aria-label="Équipes"/);
		for (const e of equipes) expect(html).toMatch(new RegExp(`<span class="impression-numero[^"]*"[^>]*>${e.numero}</span>\\s*${e.nom}`));
	});

	it('les douze mois, semaine par semaine : numéro, dates, numéro de l’équipe ; la semaine changée le dit', () => {
		const html = page(publiee);
		expect(html.match(/<table class="impression-mois[^"]*"/g)).toHaveLength(12);
		expect(html).toMatch(/<caption[^>]*>Janvier<\/caption>/);
		expect(html).toMatch(/<caption[^>]*>Décembre<\/caption>/);
		const premiere = semaines[0]!;
		expect(html).toMatch(new RegExp(`<th scope="row"[^>]*>S1</th>[\\s\\S]*?<span class="impression-numero[^"]*"[^>]*>${premiere.equipeId}</span>`));
		expect(html.match(/impression-changee/g)).toHaveLength(1);
		expect(html).toContain('changée');
	});

	it('les fêtes du centre et les manœuvres, en toutes lettres', () => {
		const html = page(publiee);
		expect(html).toContain('Sainte-Barbe, samedi 5 décembre de 18 h à 2 h, équipe 2');
		expect(html).toContain('Garde de Noël, vendredi 25 décembre, équipe 3');
		expect(html).toMatch(/dimanche 8 mars, 8 h 30\s*<\/span>\s*Feux de forêt, équipes 1 et 4<\/li>/);
		expect(html).toMatch(/dimanche 14 juin, 8 h 30\s*<\/span>\s*Secours routier, tout le centre<\/li>/);
	});

	it('un bouton ouvre la fenêtre d’impression du navigateur ; un retour au planning ; rien de cela sur le papier', () => {
		const html = page(publiee);
		expect(html).toMatch(/<button type="button" class="principal[^"]*"[^>]*>Imprimer ou enregistrer en PDF<\/button>/);
		expect(source).toMatch(/onclick=\{\(\) => window\.print\(\)\}/);
		expect(html).toContain('href="/planning?annee=2026&amp;vue=annee"');
		expect(source).toMatch(/@media print \{[\s\S]*?\.impression-actions \{\s*display: none;/);
		// Les couleurs d'équipe s'impriment ; le numéro reste lisible en noir et blanc.
		expect(source).toMatch(/print-color-adjust: exact/);
	});

	it('une seule ligne sous le retour : « Format » et le choix A4 ou A3 à gauche, le bouton à droite ; la phrase sur Safari dessous, alignée à gauche', () => {
		const html = page(publiee);
		const ligne = html.match(/<div class="impression-ligne[^"]*">([\s\S]*?)<\/button>/)?.[1] ?? '';
		expect(ligne).toMatch(/<span[^>]*id="impression-format-titre"[^>]*>Format<\/span>[\s\S]*?<ul[^>]*class="segments impression-format[^"]*"[^>]*aria-labelledby="impression-format-titre"[\s\S]*?<\/ul>[\s\S]*?<button[^>]*>Imprimer ou enregistrer en PDF/);
		// Le retour au planning reste au-dessus, hors de la ligne.
		expect(html.indexOf('href="/planning?annee=2026&amp;vue=annee"')).toBeLessThan(html.indexOf('impression-ligne'));
		// La phrase sur Safari après la ligne, pas dans la colonne du bouton ; rien n'est aligné à droite.
		expect(source).toMatch(/<\/div>\s*\{#if voie !== 'imprimer'\}\s*<p class="impression-repli" id="impression-safari">/);
		expect(source).not.toContain('impression-iphone');
		expect(source).not.toMatch(/\.impression-(repli|actions) \{[^}]*(text-align: right|align-items: flex-end)/);
		// À l'étroit, le bouton passe sous le choix, à gauche.
		expect(source).toMatch(/\.impression-ligne \{[^}]*flex-wrap: wrap;[^}]*justify-content: space-between;/);
	});

	it('A4 ou A3, toujours en paysage : le choix avant le bouton, gardé dans l’adresse ; en A3 la feuille et le texte sont plus grands', () => {
		const a4 = page(publiee);
		expect(a4).toMatch(/<ul[^>]*class="segments impression-format[^"]*"[\s\S]*?<\/ul>[\s\S]*?Imprimer ou enregistrer en PDF/);
		expect(a4).toMatch(/<a href="\?annee=2026&amp;format=a4"[^>]*aria-current="true"[^>]*>A4<\/a>/);
		expect(a4).toMatch(/<a href="\?annee=2026&amp;format=a3"(?![^>]*aria-current)[^>]*>A3<\/a>/);
		expect(tete(publiee)).toMatch(/@page \{ size: A4 landscape; \}/);
		const a3 = page({ ...publiee, format: 'a3' });
		expect(a3).toMatch(/<a href="\?annee=2026&amp;format=a3"[^>]*aria-current="true"[^>]*>A3<\/a>/);
		expect(a3).toMatch(/class="page impression[^"]*" style="--reduction: 1.25;"/);
		expect(tete({ ...publiee, format: 'a3' })).toMatch(/@page \{ size: A3 landscape; \}/);
		// Le choix ne recharge pas la page : l'adresse change sur place (le partage depuis l'iPhone la garde).
		expect(source).toMatch(/replaceState\(/);
	});

	it('année non publiée : rien à imprimer, retour au planning', () => {
		const html = page({ publiee: false, annee: 2027, aujourdhui: '2026-12-04' });
		expect(html).toContain('Le planning 2027 n’est pas encore publié.');
		expect(html).not.toContain('Imprimer ou enregistrer en PDF');
		expect(html).toContain('href="/planning?annee=2027&amp;vue=annee"');
	});

	it('beaucoup de manœuvres : la page se réduit à l’impression pour tenir sur une feuille', () => {
		const nombreuses = Array.from({ length: 60 }, (_, i) => ({ debut: `2026-${String((i % 12) + 1).padStart(2, '0')}-0${(i % 9) + 1}T08:30`, theme: `Manœuvre ${i}`, convoques: 'tous' }));
		expect(page(publiee)).toMatch(/class="page impression[^"]*" style="--reduction: 1;"/);
		expect(page({ ...publiee, manoeuvres: nombreuses })).toMatch(/style="--reduction: 0\.\d+;"/);
		expect(source).toMatch(/@media print \{[\s\S]*?\.impression \{[^}]*zoom: var\(--reduction\);/);
	});

	it('une équipe archivée : ni « 0 » ni numéro inventé, un tiret et « Équipe archivée » dans la légende ; la légende ne garde que les équipes de l’année', () => {
		const html = page({ ...publiee, equipes: [...equipes, { id: 5, numero: 5, nom: 'Équipe 5', couleur: '#000000' }], semaines: semaines.map((s, i) => (i === 0 ? { ...s, equipeId: 99 } : s)), fetes: [{ nom: 'Garde de Noël', debut: '2026-12-25T12:00', fin: null, equipeId: 99 }] });
		expect(html).not.toMatch(/>0<\/span>/);
		expect(html).not.toContain('Équipe 5');
		expect(html).toMatch(/<span class="impression-numero[^"]*"[^>]*>–<\/span>\s*Équipe archivée/);
		expect(html).toMatch(/<th scope="row"[^>]*>S1<\/th>[\s\S]*?<span class="impression-numero[^"]*"[^>]*>–<\/span>/);
		expect(html).toContain('Garde de Noël, vendredi 25 décembre, équipe archivée');
	});

	it('l’appli installée sur iPhone, où l’impression ne répond pas, partage la page ou copie son lien, puis invite à ouvrir Safari', () => {
		// Au chargement, la page s'affiche comme partout. La voie de l'iPhone se choisit une fois, dans le navigateur.
		expect(page(publiee)).toContain('Imprimer ou enregistrer en PDF');
		expect(source).toMatch(/onMount\(\(\) => \{\s*const \{ ios, installee \} = appareil\(\);\s*voie = voieImpression\(\{ ios, installee, partage: 'share' in navigator \}\)/);
		expect(source).toMatch(/partagerPage\(navigator, `Planning \$\{data\.annee\}`, location\.href\)/);
		expect(source).toMatch(/copierLien\(navigator, location\.href\)/);
		// Un seul bouton, qui change de libellé : le focus reste dessus quand le partage refusé passe à la copie.
		expect(source).toMatch(/<Bouton onclick=\{voie === 'partager' \? partager : copier\} decrit="impression-safari">\{voie === 'partager' \? 'Partager la page' : 'Copier le lien'\}<\/Bouton>/);
		expect(source).toContain('<p class="impression-repli" id="impression-safari">Ouvrez cette page dans Safari pour l’imprimer. Safari peut vous demander de vous connecter.</p>');
		// Chaque réponse se dit aux lecteurs d'écran, même répétée ; le lien à recopier y figure.
		expect(source).toMatch(/<p class="impression-copie" role="status">\{annonce\}<\/p>/);
		expect(source).toContain('Partage indisponible. Copiez le lien.');
		expect(source).toContain('Lien copié. Collez-le dans Safari.');
		expect(source).toContain('Copie refusée. Recopiez ce lien dans Safari, ${location.href}');
		expect(source).toMatch(/annonce = '';\s*await tick\(\);/);
	});

	it('une manœuvre sans équipe enregistrée garde son thème seul', () => {
		expect(page({ ...publiee, manoeuvres: [{ debut: '2026-03-08T08:30', theme: 'Feux de forêt', convoques: [] }] })).toMatch(/Feux de forêt<\/li>/);
	});

	it('sans JavaScript : une phrase dit d’utiliser la commande Imprimer du navigateur', () => {
		expect(page(publiee)).toMatch(/<noscript><p class="impression-repli[^"]*">Utilisez la commande Imprimer de votre navigateur\.<\/p><\/noscript>/);
		expect(page({ publiee: false, annee: 2027, aujourdhui: '2026-12-04' })).not.toContain('<noscript>');
	});
});
