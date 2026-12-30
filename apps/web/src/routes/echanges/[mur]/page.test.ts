import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { PublicationVue } from '@gyro-caserne/socle';
import { readFileSync } from 'node:fs';
import Page from './+page.svelte';

const source = readFileSync(new URL('../../../lib/ui/Publication.svelte', import.meta.url), 'utf8');

const pub = (p: Partial<PublicationVue> = {}): PublicationVue => ({
	id: 1,
	cle: 'vie',
	auteur: { prenom: 'Alice', nom: 'Martin', couleur: null, role: null, ecrireA: null },
	comite: null,
	type: 'message',
	texte: 'Bonjour',
	creeLe: '2026-10-28T14:05:00',
	modifieeLe: null,
	modifieePar: null,
	epinglee: false,
	commentairesFermes: false,
	annulee: false,
	photos: [],
	pdf: null,
	jaime: 0,
	commentaires: 0,
	jaimeParMoi: false,
	evenement: null,
	sondage: null,
	priseDeConnaissance: null,
	derniersCommentaires: [],
	droits: { modifier: false, supprimer: false, epingler: false, fermer: false, suivre: false },
	...p
});
const mur = { cle: 'vie', nom: 'Vie du centre', type: 'vie', peutPublier: true, peutReagir: true, peutModerer: false, lectureSeule: false };
const equipes = [
	{ id: 1, nom: 'Équipe 1', active: 1 },
	{ id: 2, nom: 'Équipe 2', active: 1 },
	{ id: 3, nom: 'Équipe 3', active: 0 }
];
const tuile = (cle: string, autre: Record<string, unknown> = {}) => ({ cle, membre: true, icone: null, couleur: null, numero: null, derniere: null, nouveautes: 0, aConfirmer: 0, ...autre });
const sections = {
	centre: tuile('centre', { icone: 'maison', nom: 'Le centre', type: 'centre' }),
	groupes: [tuile('equipe:1', { couleur: '#d4a017', numero: 1, nom: 'Équipe 1', type: 'equipe' }), tuile('vie', { icone: 'groupe', nom: 'Vie du centre', type: 'vie' })],
	autres: [],
	supervision: []
};
const html = (data: Record<string, unknown> = {}, form: unknown = null, niveau = 'equilibre') =>
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	render(Page as any, {
		props: { data: { mur, audience: 38, epinglees: [], publications: [], suite: null, equipes, plusAnciennes: false, anniversaires: [], sections, ...data }, form },
		context: new Map([['affichage', { niveau, theme: 'auto' }]])
	}).body;

describe('page d’un mur', () => {
	it('cibles du focus après « Publier » : chaque publication, puis le titre du mur', () => {
		const page = html({ epinglees: [pub({ id: 9, epinglee: true })], publications: [pub()] });
		expect(page).toMatch(/<article[^>]*id="publication-9"[^>]*tabindex="-1"/);
		expect(page).toMatch(/<article[^>]*id="publication-1"[^>]*tabindex="-1"/);
		expect(page).toMatch(/<h1 id="titre-mur" tabindex="-1"/);
	});

	it('le texte n’est jamais interprété comme du HTML', () => {
		const page = html({ publications: [pub({ texte: '<img src=x onerror=alert(1)>\nLigne 2' })] });
		expect(page).not.toContain('<img src=x');
		expect(page).toContain('&lt;img src=x onerror=alert(1)>\nLigne 2');
	});

	it('épinglées puis publications, auteur et date, « Voir plus »', () => {
		const page = html({ epinglees: [pub({ id: 9, texte: 'Épinglée', epinglee: true })], publications: [pub()], suite: 1 });
		expect(page.indexOf('Épinglée')).toBeLessThan(page.indexOf('Bonjour'));
		expect(page).toContain('Alice Martin');
		expect(page).toContain('<time datetime="2026-10-28T14:05:00"');
		expect(page).toContain('href="?avant=1"');
		expect(page).not.toContain('Revenir aux plus récentes');
		expect(html({ plusAnciennes: true })).toContain('Revenir aux plus récentes');
	});

	it('un PDF : carte avec l’aperçu, le nom, les pages et le poids, qui l’ouvre dans la visionneuse (sans JavaScript, dans un nouvel onglet)', () => {
		const page = html({ publications: [pub({ id: 4, pdf: { nom: 'Note de service', pages: 3, taille: 240 * 1024, apercu: true } })] });
		const carte = page.match(/<a[^>]*class="carte-pdf[^"]*"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
		expect(carte).toMatch(/href="\/echanges\/pdf\/4"/);
		expect(carte).toMatch(/data-pdf="Note de service"/);
		expect(carte).toMatch(/target="_blank"/);
		expect(carte).toMatch(/rel="noopener"/);
		expect(carte).not.toContain('data-visionneuse');
		// Nommée par son seul texte, sans aria-label : le nom entendu est celui qu'on lit.
		expect(carte).not.toContain('aria-label');
		// L'aperçu est décoratif : la carte se nomme par son texte.
		expect(carte).toMatch(/<img src="\/echanges\/pdf\/4\/apercu" alt=""/);
		expect(carte.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).toBe('Note de service, 3 pages, 240 Ko, PDF');
		// Sans aperçu ni pages (PDF protégé, envoyé sans JavaScript) : l'icône et le poids seuls.
		const sans = html({ publications: [pub({ id: 5, pdf: { nom: 'Scan', pages: null, taille: 300, apercu: false } })] });
		expect(sans).not.toContain('/echanges/pdf/5/apercu');
		expect(sans.match(/<a[^>]*class="carte-pdf[^"]*"[^>]*>[\s\S]*?<\/a>/)?.[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).toBe('Scan, 1 Ko, PDF');
		expect(html({ publications: [pub()] })).not.toContain('carte-pdf');
	});

	it('montre l’événement, le sondage, les photos privées et les comptes, en texte', () => {
		const page = html({
			publications: [
				pub({
					type: 'evenement',
					evenement: { debut: '2026-11-05T19:30', fin: null, lieu: 'Caserne', convoques: [2], convoque: true, moment: 'avenir' as const, reponse: null, compte: { present: 0, absent: 0, incertain: 0 }, presents: [] },
					sondage: { question: 'Petit déjeuner ?', reponses: ['Oui', 'Non'], ouverture: null, cloture: null, etat: 'ouvert', resultats: [3, 1], votes: [0], votants: 4, plusieurs: false, seul: null, nominatif: false },
					photos: [7, 8],
					jaime: 2,
					commentaires: 1
				})
			]
		});
		expect(page).toContain('Événement');
		expect(page).toMatch(/role="img"[^>]*aria-label="jeudi 5 novembre"/);
		expect(page).toContain('19 h 30, Caserne');
		expect(page).toContain('Équipe 2 (vous l’êtes)');
		expect(page).toContain('Oui : 3 voix, 75 % (votre choix)');
		expect(page).toContain('src="/echanges/photo/7"');
		expect(page).toContain('alt="Photo 2 sur 2, publiée par Alice Martin"');
		// Chaque photo s'ouvre en grand dans la visionneuse ; sans JavaScript, le lien mène à la photo.
		expect(page).toMatch(/<a href="\/echanges\/photo\/7" data-visionneuse=""[^>]*><img src="\/echanges\/photo\/7"/);
		expect(page).toContain('2 j’aime, 1 commentaire');
	});

	it('photos en mosaïque : une galerie par publication, de 1 à 4, mêmes marges et mêmes coins', () => {
		for (const n of [1, 2, 3, 4]) {
			const page = html({ publications: [pub({ photos: Array.from({ length: n }, (_, i) => i + 10) })] });
			expect(page, String(n)).toMatch(new RegExp(`<ul class="mosaique mosaique-${n}[^"]*" data-galerie=""`));
			expect(page.match(/data-visionneuse/g), String(n)).toHaveLength(n);
		}
		expect(html({ publications: [pub()] })).not.toContain('mosaique');
		const style = source.slice(source.indexOf('<style'));
		// Une seule : entière, sans recadrage, hauteur limitée.
		expect(style).toMatch(/\.mosaique-1 img \{[^}]*object-fit: contain;[^}]*max-height: [^;]+;/);
		// Plusieurs : une grille aux proportions fixes, les photos la remplissent.
		expect(style).toMatch(/\.mosaique:not\(\.mosaique-1\) img \{[^}]*height: 100%;[^}]*object-fit: cover;/);
		expect(style).toMatch(/\.mosaique-3 li:first-child \{\s*grid-row: span 2;/);
		expect(style).toMatch(/\.mosaique-4 \{[^}]*grid-template-rows: repeat\(2, minmax\(0, 1fr\)\);/);
		// Mêmes marges et mêmes coins pour toutes : aucun cas à part bord à bord.
		expect(style).toMatch(/\.mosaique \{[^}]*margin: 0 var\(--espace-16\);[^}]*border-radius: var\(--rayon-bouton\);[^}]*overflow: hidden;/);
		expect(style).not.toMatch(/\.mosaique-\d \{[^}]*(margin|padding|border-radius)/);
		expect(style).not.toMatch(/\.photos\b/);
		// Le joint entre les photos, en jeton.
		expect(style).toMatch(/\.mosaique \{[^}]*gap: var\(--espace-2\);/);
		// Deux photos : des cases carrées, pas des portraits qui recadrent les paysages.
		expect(style).toMatch(/\.mosaique-2 \{\s*aspect-ratio: 2 \/ 1;/);
		// Une seule : sa place est réservée avant le chargement (pas de saut du fil), dans une case carrée de hauteur limitée.
		expect(style).toMatch(/\.mosaique-1 img \{[^}]*aspect-ratio: 1 \/ 1;/);
	});

	it('au nom d’un comité : son icône et son nom, « par » l’auteur dessous, sans initiales ni rôle', () => {
		const auteur = { prenom: 'Alice', nom: 'Martin', couleur: '#c2185b', role: 'Chef de garde', ecrireA: 7 };
		const page = html({ estPersonne: true, publications: [pub({ auteur, comite: { nom: 'Amicale', icone: 'coeur' }, texte: 'Repas de Sainte-Barbe' })] });
		expect(page).toMatch(/<strong id="auteur-1">Amicale<\/strong>/);
		expect(page).toMatch(/class="icone-appli[^"]*" aria-hidden="true"><svg[^>]*><path d="M12 20/);
		expect(page).toMatch(/par Alice Martin, <time/);
		expect(page).not.toContain('class="visage');
		expect(page).not.toContain('Chef de garde');
		// « Répondre en privé » écrit à la personne, pas au comité.
		expect(html({ estPersonne: true, messagerie: true, publications: [pub({ auteur, comite: { nom: 'Amicale', icone: 'coeur' } })] })).toMatch(/aria-label="Répondre en privé à Alice Martin"/);
	});

	it('une manœuvre annulée par le planning : « Annulée », plus de réponse ; signée « Planning » avec l’icône du calendrier, jamais d’initiales', () => {
		const evenement = { debut: '2026-11-05T19:30', fin: null, lieu: 'Caserne', convoques: [2], convoque: true, moment: 'avenir' as const, reponse: null, compte: { present: 0, absent: 0, incertain: 0 }, presents: [] };
		const auteur = { prenom: 'Planning', nom: '', couleur: null, role: null, ecrireA: null, appli: true as const };
		const ouverte = html({ estPersonne: true, publications: [pub({ type: 'evenement', auteur, texte: 'Manœuvre : Feux de forêt', evenement })] });
		expect(ouverte).toMatch(/<strong id="auteur-\d+">Planning<\/strong>/);
		expect(ouverte).toMatch(/class="icone-appli[^"]*" aria-hidden="true"><svg[^>]*><path d="M4 6h16v14H4z/);
		expect(ouverte).not.toContain('class="visage');
		expect(ouverte).not.toContain('Modifiée par');
		expect(ouverte).toContain('aria-label="Votre réponse"');
		const annulee = html({ estPersonne: true, publications: [pub({ type: 'evenement', auteur, texte: 'Manœuvre : Feux de forêt', evenement, annulee: true, modifieeLe: '2026-11-18T19:02', modifieePar: { nom: 'Claire Martin', le: '2026-11-18T19:02' } })] });
		expect(annulee).toContain('Annulée');
		expect(annulee).toContain('Modifiée par Claire Martin, le 18/11 à 19 h 02');
		expect(annulee).not.toContain('aria-label="Votre réponse"');
	});

	it('un événement avec sa fin (une manœuvre) : « 7 h 45 à 12 h » ; sans fin, l’heure de début seule', () => {
		const evenement = { debut: '2026-11-29T07:45', fin: '2026-11-29T12:00', lieu: 'Caserne', convoques: 'tous' as const, convoque: true, moment: 'avenir' as const, reponse: null, compte: { present: 0, absent: 0, incertain: 0 }, presents: [] };
		expect(html({ publications: [pub({ type: 'evenement', evenement })] })).toContain('7 h 45 à 12 h, Caserne');
		expect(html({ publications: [pub({ type: 'evenement', evenement: { ...evenement, fin: null } })] })).toContain('7 h 45, Caserne');
	});

	it('aucun « Plus » sur le mur : épingler, fermer les commentaires, modifier, supprimer sont sur la page de la publication', () => {
		const tout = html({ estPersonne: true, messagerie: true, publications: [pub({ auteur: { prenom: 'Alice', nom: 'Martin', couleur: null, role: null, ecrireA: 5 }, droits: { modifier: true, supprimer: true, epingler: true, fermer: true, suivre: true } })] });
		for (const geste of ['?/epingler', '?/modifier', '?/supprimer', '?/fermerCommentaires', 'class="plus', '>Plus<']) expect(tout, geste).not.toContain(geste);
	});

	it('de retour d’une publication supprimée, le mur le dit, puis retire ?supprimee de l’adresse', () => {
		expect(html({ supprimee: true })).toMatch(/<p class="mur-supprimee[^"]*">Publication supprimée\.<\/p>/);
		expect(html()).not.toContain('Publication supprimée.');
		const mur = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
		expect(mur).toMatch(/searchParams\.delete\('supprimee'\)/);
		expect(mur).toMatch(/replaceState\(/);
	});

	it('qui peut gérer une publication y accède toujours depuis le mur, même commentaires fermés ou mur en lecture seule', () => {
		const droits = { modifier: false, supprimer: true, epingler: false, fermer: false, suivre: false };
		const lien = /<a class="pilule publication-gerer[^"]*" href="\/echanges\/vie\/1#gerer-publication" aria-label="Gérer la publication d’Alice Martin">Gérer<\/a>/;
		expect(html({ publications: [pub({ droits, commentairesFermes: true })] })).toMatch(lien);
		expect(html({ mur: { ...mur, lectureSeule: true, peutReagir: false }, publications: [pub({ droits })] })).toMatch(lien);
		expect(html({ publications: [pub({ droits: { ...droits, supprimer: false, suivre: true } })] })).not.toContain('publication-gerer');
	});

	it('plus de formulaire en bas du mur : un lien « Publier dans <mur> », pour qui peut publier', () => {
		const page = html();
		expect(page).not.toContain('?/publier');
		expect(page).toMatch(/<a[^>]*href="\/echanges\/publier\?mur=vie"[^>]*>[\s\S]*Publier dans Vie du centre/);
		expect(html({ mur: { ...mur, cle: 'equipe:1', nom: 'Équipe 1', type: 'equipe' } })).toContain('href="/echanges/publier?mur=equipe%3A1"');
		expect(html({ mur: { ...mur, peutPublier: false, lectureSeule: true } })).not.toContain('/echanges/publier');
		expect(html({ mur: { ...mur, cle: 'centre', peutPublier: false } })).toContain('seuls ses modérateurs y publient');
	});

	it('la bande du mur : son nom, à quoi il sert et qui le voit, en texte', () => {
		const centre = html({ mur: { ...mur, cle: 'centre', nom: 'Le centre', type: 'centre' } });
		expect(centre).toMatch(/<h1[^>]*>Le centre<\/h1>/);
		expect(centre).toContain('Les infos officielles du chef et de l’adjoint');
		expect(centre).toContain('Visible par tous les agents du centre (38)');
		const equipe = html({ mur: { ...mur, cle: 'equipe:1', nom: 'Équipe 1', type: 'equipe' }, audience: 9 });
		expect(equipe).toContain('Visible par les 9 membres de l’équipe 1, le chef et l’adjoint');
		expect(equipe).toContain('#d4a017');
		// « Votre équipe » pour la sienne seulement ; le chef qui lit une autre équipe voit une phrase neutre.
		expect(html({ mur: { ...mur, cle: 'equipe:1', nom: 'Équipe 1', type: 'equipe' }, sienne: true })).toContain('Votre équipe d’astreinte');
		expect(equipe).toContain('Une équipe d’astreinte du centre');
		expect(equipe).not.toContain('Votre équipe');
	});

	it('un comité : pas de phrase qui répète son nom ; sans membre, la bande le dit', () => {
		const comite = html({ mur: { ...mur, cle: 'comite:1', nom: 'Comité du centre', type: 'comite' }, audience: 0 });
		expect(comite).toMatch(/<h1[^>]*>Comité du centre<\/h1>/);
		expect(comite).not.toContain('class="phrase"');
		expect(comite).toContain('Aucun membre pour l’instant. Visible par le chef et l’adjoint');
		expect(comite).not.toContain('0 membres');
	});

	it('l’auteur : visage, nom et rôle ; le super administrateur s’affiche sans planter', () => {
		const chef = html({ publications: [pub({ auteur: { prenom: 'Claire', nom: 'Chef', couleur: '#0f4c8a', role: 'Chef de centre', ecrireA: null } })] });
		expect(chef).toMatch(/aria-hidden="true"[^>]*>CC</);
		expect(chef).toContain('Chef de centre');
		const sup = html({ publications: [pub({ auteur: { prenom: 'Super', nom: 'administrateur', couleur: null, role: null, ecrireA: null } })] });
		expect(sup).toContain('>SA<');
		expect(sup).toContain('Super administrateur');
	});

	it('refus affichés au bon endroit', () => {
		const refus = html({ publications: [pub(), pub({ id: 2 })] }, { cible: 'publication:1', message: 'Vous n’avez pas le droit de faire cela.' });
		expect(refus.match(/Vous n’avez pas le droit de faire cela\./g)).toHaveLength(2);
	});

	it('anniversaires du jour en tête, sans l’âge ; rien s’il n’y en a pas', () => {
		const vie = html({ anniversaires: [{ id: 1, prenom: 'Alice', nom: 'Martin', geste: 'souhaiter' }, { id: 2, prenom: 'Bruno', nom: 'Petit', geste: 'souhaite' }, { id: 3, prenom: 'Chloé', nom: 'Roux', geste: null }], epinglees: [pub({ epinglee: true })] });
		expect(vie).toContain('Bon anniversaire à Alice Martin, Bruno Petit et Chloé Roux !');
		expect(vie.indexOf('Bon anniversaire')).toBeLessThan(vie.indexOf('Épinglées'));
		expect(vie.indexOf('<h1')).toBeLessThan(vie.indexOf('Bon anniversaire'));
		// Sous le bandeau, un geste par collègue : « Souhaiter », « Souhaité », rien pour soi-même.
		expect(vie).toMatch(/Alice Martin<\/span>[\s\S]*?action="\/echanges\?\/souhaiter"[\s\S]*?name="id" value="1"/);
		expect(vie).toMatch(/Bruno Petit<\/span>[\s\S]*?Souhaité/);
		expect(vie).not.toMatch(/Chloé Roux<\/span>/);
		expect(html({ anniversaires: [{ id: 1, prenom: 'Alice', nom: 'Martin', geste: null }] })).toContain('Bon anniversaire à Alice Martin !');
		expect(html()).not.toContain('anniversaire');
	});

	it('une seule zone annoncée (status, alert) par page', () => {
		const page = html({ publications: [pub(), pub({ id: 2 })], epinglees: [pub({ id: 3 })] }, { cible: 'publication:2', succes: 'Publication épinglée.' });
		expect(page.match(/role="status"/g)).toHaveLength(1);
		expect(page.match(/role="alert"/g)).toHaveLength(1);
		expect(page).toMatch(/role="status">Publication épinglée\.</);
		expect(page).toMatch(/class="pages[^"]*sous-le-lien/);
	});
});

describe('gestes sur une publication', () => {
	const agir = (p: PublicationVue, data: Record<string, unknown> = {}) => html({ publications: [p], estPersonne: true, ...data });
	const commentaire = (id: number, texte: string, photos: number[] = []) => ({ id, auteur: { prenom: 'Bruno', nom: 'Petit' }, texte, creeLe: '2026-10-28T15:00', supprimable: false, photos });

	it('« J’aime » : bouton à bascule avec le nombre ; en texte pour qui ne peut pas agir', () => {
		const aime = agir(pub({ jaime: 3, jaimeParMoi: true }));
		expect(aime).toContain('action="?/aimer"');
		expect(aime).toMatch(/<button[^>]*aria-pressed="true"[^>]*>J’aime <span[^>]*>3<\/span>/);
		expect(aime).toMatch(/name="oui" value="0"/);
		expect(agir(pub({ jaime: 0 }))).toMatch(/<button[^>]*aria-pressed="false"[^>]*>J’aime/);
		expect(html({ publications: [pub({ jaime: 2 })] })).not.toContain('?/aimer');
		expect(agir(pub({ jaime: 2 }), { mur: { ...mur, lectureSeule: true, peutPublier: false } })).not.toContain('?/aimer');
	});

	it('les 2 derniers commentaires, puis « Voir les N commentaires » ou « Commenter »', () => {
		const page = agir(pub({ commentaires: 5, derniersCommentaires: [commentaire(4, 'Quatre'), commentaire(5, 'Cinq')] }));
		expect(page).toContain('Quatre');
		expect(page).toContain('Bruno Petit');
		expect(page).toMatch(/href="\/echanges\/vie\/1"[^>]*>Voir les 5 commentaires/);
		expect(agir(pub({ commentaires: 1, derniersCommentaires: [commentaire(4, 'Seul')] }))).toMatch(/href="\/echanges\/vie\/1#commenter"[^>]*>Commenter/);
		// Les photos d'un commentaire, en petit, une galerie à part de celle de la publication.
		const avecPhotos = agir(pub({ commentaires: 1, photos: [3], derniersCommentaires: [commentaire(4, 'Vu', [8])] }));
		expect(avecPhotos.match(/data-galerie/g)).toHaveLength(2);
		expect(avecPhotos).toMatch(/<ul class="commentaire-photos[^"]*" data-galerie="">(<!--[^>]*-->|\s)*<li><a href="\/echanges\/photo\/8" data-visionneuse/);
		const fermes = agir(pub({ commentairesFermes: true }));
		expect(fermes).not.toContain('>Commenter<');
		expect(fermes).toContain('commentaires fermés');
	});

	it('réponse à l’événement : trois boutons à bascule, pour les convoqués seulement ; comptes en texte', () => {
		const evenement = { debut: '2026-11-05T19:30', fin: null, lieu: 'Caserne', convoques: 'tous' as const, convoque: true, moment: 'avenir' as const, reponse: 'incertain' as const, compte: { present: 2, absent: 0, incertain: 1 }, presents: [] };
		const page = agir(pub({ type: 'evenement', evenement }));
		expect(page).toContain('action="?/repondre"');
		for (const [valeur, libelle, appuye] of [['present', 'Présent', false], ['absent', 'Absent', false], ['incertain', 'Incertain', true]])
			expect(page).toMatch(new RegExp(`<button[^>]*name="reponse" value="${valeur}"[^>]*aria-pressed="${appuye}"[^>]*>${libelle}</button>`));
		expect(page).toContain('2 présents, 0 absent, 1 incertain');
		// Un bloc segmenté : la réponse choisie en encre pleine, en gras et cochée (règle commune de app.css), une seule.
		expect(page).toMatch(/role="group" aria-label="Votre réponse" class="segments reponses/);
		expect(page.match(/aria-pressed="true"/g)).toHaveLength(1);
		expect(agir(pub({ type: 'evenement', evenement: { ...evenement, reponse: null } }))).not.toContain('aria-pressed="true"');
		expect(agir(pub({ type: 'evenement', evenement: { ...evenement, convoque: false } }))).not.toContain('?/repondre');
	});

	it('événement commencé : « En cours » écrit pendant 3 h, plus de réponse ; fini : ni l’un ni l’autre', () => {
		const evenement = { debut: '2026-11-05T19:30', fin: null, lieu: 'Caserne', convoques: 'tous' as const, convoque: true, moment: 'enCours' as const, reponse: null, compte: { present: 2, absent: 0, incertain: 1 }, presents: [] };
		const enCours = agir(pub({ type: 'evenement', evenement }));
		expect(enCours).toMatch(/>En cours</);
		expect(enCours).not.toContain('?/repondre');
		expect(enCours).toContain('2 présents, 0 absent, 1 incertain');
		const passe = agir(pub({ type: 'evenement', evenement: { ...evenement, moment: 'passe' } }));
		expect(passe).not.toMatch(/>En cours</);
		expect(passe).not.toContain('?/repondre');
	});

	it('sondage d’un événement : sans convocation, ni vote ni changement de vote, et la raison', () => {
		const evenement = { debut: '2026-11-05T19:30', fin: null, lieu: 'Caserne', convoques: [2], convoque: false, moment: 'avenir' as const, reponse: null, compte: { present: 0, absent: 0, incertain: 0 }, presents: [] };
		const sondage = { question: 'Petit déjeuner ?', reponses: ['Oui', 'Non'], ouverture: null, cloture: null, etat: 'ouvert' as const, resultats: null, votes: [], votants: null, plusieurs: false, seul: null, nominatif: false };
		const sansVote = agir(pub({ type: 'evenement', evenement, sondage }));
		expect(sansVote).not.toContain('action="?/voter"');
		expect(sansVote).toContain('Sondage réservé aux convoqués.');
		const dejaVote = agir(pub({ type: 'evenement', evenement, sondage: { ...sondage, resultats: [1, 0], votes: [0], votants: 1 } }));
		expect(dejaVote).toContain('Oui : 1 voix, 100 % (votre choix)');
		expect(dejaVote).not.toContain('Changer mon vote');
		expect(dejaVote).toContain('Sondage réservé aux convoqués.');
		expect(agir(pub({ type: 'evenement', evenement: { ...evenement, convoque: true }, sondage }))).toContain('action="?/voter"');
	});

	it('sondage : les choix, puis les résultats en nombre et en pourcentage (jamais la couleur seule)', () => {
		const sondage = { question: 'Petit déjeuner ?', reponses: ['Oui', 'Non'], ouverture: null, cloture: null, etat: 'ouvert' as const, resultats: [3, 1], votes: [], votants: 4, plusieurs: false, seul: null, nominatif: false };
		const avant = agir(pub({ sondage }));
		expect(avant).toContain('action="?/voter"');
		expect(avant).toMatch(/<button[^>]*name="reponse" value="0"[^>]*>Oui</);
		expect(avant).toContain('4 réponses');
		expect(avant).not.toContain('75 %');
		const apres = agir(pub({ sondage: { ...sondage, votes: [0] } }));
		expect(apres).toContain('Oui : 3 voix, 75 % (votre choix)');
		expect(apres).toContain('Non : 1 voix, 25 %');
		expect(apres).toMatch(/class="barre[^"]*" aria-hidden="true"/);
		expect(apres).toContain('Changer mon vote');
		// Sans pouvoir voter : les résultats.
		expect(html({ publications: [pub({ sondage })] })).toContain('Oui : 3 voix, 75 %');
		// Résultats non transmis (pas encore voté) : ni voix ni nombre de réponses.
		const cache = { ...sondage, resultats: null };
		expect(agir(pub({ sondage: cache }))).toContain('action="?/voter"');
		expect(agir(pub({ sondage: cache }))).not.toContain('0 réponse');
		const lecture = html({ publications: [pub({ sondage: cache })] });
		expect(lecture).toContain('Les résultats sont réservés à ceux qui ont voté.');
		expect(lecture).not.toContain('voix');
	});

	it('prise de connaissance : bouton, puis la date', () => {
		const avant = agir(pub({ type: 'annonce', priseDeConnaissance: { le: null, faites: 0, attendues: 3 } }));
		expect(avant).toContain('action="?/prendreConnaissance"');
		expect(avant).toContain('>J’ai pris connaissance<');
		const apres = agir(pub({ type: 'annonce', priseDeConnaissance: { le: '2026-10-28T14:30:00', faites: 1, attendues: 3 } }));
		expect(apres).not.toContain('?/prendreConnaissance');
		expect(apres).toContain('Vous avez pris connaissance le 28 octobre, 14 h 30.');
		// L’auteur n’a pas à prendre connaissance de son annonce ; il en voit le suivi.
		const auteur = agir(pub({ type: 'annonce', priseDeConnaissance: { le: null, faites: 0, attendues: 3 }, droits: { modifier: true, supprimer: true, epingler: false, fermer: true, suivre: true } }));
		expect(auteur).not.toContain('?/prendreConnaissance');
		expect(auteur).toMatch(/<a href="\/echanges\/vie\/1#suivi" class="lecture[^"]*vers-suivi">[\s\S]*?0 sur 3 ont confirmé[\s\S]*?, voir le suivi[\s\S]*?class="chevron[\s\S]*?<\/a>/);
		expect(auteur).not.toContain('Voir le suivi');
	});

});


describe('cartes par type', () => {
	const agir = (p: PublicationVue, niveau = 'equilibre') => html({ publications: [p], estPersonne: true }, null, niveau);

	it('annonce à confirmer : bandeau, barre et « 12 sur 38 ont confirmé », puis le bouton', () => {
		const page = agir(pub({ type: 'annonce', priseDeConnaissance: { le: null, faites: 12, attendues: 38 } }));
		expect(page).toContain('Annonce à lire et confirmer');
		expect(page).toContain('12 sur 38 ont confirmé');
		expect(page).toContain('>J’ai pris connaissance<');
		expect(agir(pub({ type: 'annonce', epinglee: true, priseDeConnaissance: { le: null, faites: 1, attendues: 38 } }))).toContain('Annonce épinglée, à lire et confirmer');
		// Le verbe suit l'ensemble : « a » seulement quand une seule personne est attendue.
		const lu = (faites: number, attendues: number) => agir(pub({ type: 'annonce', priseDeConnaissance: { le: null, faites, attendues } }));
		expect(lu(0, 38)).toContain('0 sur 38 ont confirmé');
		expect(lu(1, 38)).toContain('1 sur 38 ont confirmé');
		expect(lu(0, 1)).toContain('0 sur 1 a confirmé');
		expect(lu(1, 1)).toContain('1 sur 1 a confirmé');
	});

	it('événement : heure, lieu et convoqués groupés à côté de la tuile ; le texte dessous, pleine largeur, sans gras', () => {
		const evenement = { debut: '2026-11-05T19:00', fin: '2026-11-05T21:00', lieu: 'Caserne', convoques: [2], convoque: false, moment: 'avenir' as const, reponse: null, compte: { present: 0, absent: 0, incertain: 0 }, presents: [] };
		const page = html({ publications: [pub({ type: 'evenement', texte: 'Manœuvre incendie\nTenue de feu.', evenement })] });
		const tete = page.slice(page.indexOf('class="rdv'), page.indexOf('</div>', page.indexOf('class="rdv')));
		expect(tete).toMatch(/aria-label="jeudi 5 novembre"[\s\S]*?19 h à 21 h, Caserne[\s\S]*?Convoqués : Équipe 2/);
		expect(tete).not.toContain('Manœuvre incendie');
		expect(page.replace(/<!--[^>]*-->/g, '')).toMatch(/<p class="texte publication-texte[^"]*" id="texte-1">Manœuvre incendie\nTenue de feu\.<\/p>/);
		expect(page.indexOf('Convoqués')).toBeLessThan(page.indexOf('id="texte-1"'));
		expect(page.indexOf('id="texte-1"')).toBeLessThan(page.indexOf('class="presents'));
		expect(page).not.toMatch(/<strong[^>]*>Manœuvre incendie/);
	});

	it('texte long : entier sans JavaScript ; replié à six lignes avec « Lire la suite » (aria-expanded) une fois la page prête ; entier sur la page de la publication ; commentaires inchangés', () => {
		const long = Array.from({ length: 20 }, (_, i) => `Ligne ${i + 1}`).join('\n');
		const page = html({ publications: [pub({ texte: long })] });
		expect(page).toContain(long);
		expect(page).not.toMatch(/class="texte publication-texte[^"]*replie/);
		expect(page).not.toContain('Lire la suite');
		// Le bouton n'existe qu'avec JavaScript, une fois le texte mesuré.
		expect(source).toMatch(/\{#if longue\}<button type="button" class="lire-suite" aria-expanded=\{deplie \? 'true' : 'false'\} aria-controls="texte-\{p\.id\}"/);
		expect(source).toContain("{deplie ? 'Réduire le texte' : 'Lire la suite'}");
		expect(source).toMatch(/class:replie=\{mesure && !deplie\}/);
		// La mesure est refaite quand le texte change, une fois les polices chargées et quand la largeur change.
		expect(source).toMatch(/\$effect\(\(\) => \{\s*void p\.texte;\s*untrack\(\(\) => void mesurer\(\)\);/);
		expect(source).toMatch(/onMount\(\(\) => \(seule \|\| !texte \? undefined : surveillerRepli\(texte, mesurer\)\)\)/);
		expect(source).toMatch(/if \(seule \|\| deplie \|\| !texte\) return;/);
		const style = source.slice(source.indexOf('<style'));
		expect(style).toMatch(/\.publication-texte\.replie \{[^}]*-webkit-line-clamp: 6;[^}]*overflow: hidden;/);
		// Les commentaires gardent leur texte entier.
		expect(style).not.toMatch(/\.commentaires[^{]*\{[^}]*line-clamp/);
	});

	it('événement : la tuile date, les présents et trois boutons avec leur mot', () => {
		const presents = [
			{ prenom: 'Tom', nom: 'Agent', couleur: '#d4a017' },
			{ prenom: 'Rémi', nom: 'Roux', couleur: null }
		];
		const evenement = { debut: '2026-11-05T19:00', fin: null, lieu: 'Plateforme du centre', convoques: 'tous' as const, convoque: true, moment: 'avenir' as const, reponse: null, compte: { present: 14, absent: 3, incertain: 2 }, presents };
		const page = agir(pub({ type: 'evenement', evenement }));
		expect(page).toMatch(/role="img"[^>]*aria-label="jeudi 5 novembre"/);
		expect(page).toContain('19 h, Plateforme du centre');
		expect(page).toContain('14 présents, 3 absents, 2 incertains');
		expect(page).toContain('>TA<');
		for (const mot of ['Présent', 'Absent', 'Incertain']) expect(page).toMatch(new RegExp(`aria-pressed="false"[^>]*>${mot}</button>`));
	});

	it('qui voit le suivi (auteur, modérateurs) l’ouvre d’un geste par la ligne de présence ou de confirmation ; les autres lisent la ligne', () => {
		const evenement = { debut: '2026-11-05T19:00', fin: null, lieu: 'Caserne', convoques: 'tous' as const, convoque: true, moment: 'avenir' as const, reponse: null, compte: { present: 4, absent: 1, incertain: 0 }, presents: [] };
		const droits = { modifier: false, supprimer: true, epingler: true, fermer: true, suivre: true };
		const moderateur = agir(pub({ type: 'evenement', evenement, droits }));
		expect(moderateur).toMatch(/<a href="\/echanges\/vie\/1#suivi" class="presents[^"]*vers-suivi">[\s\S]*?4 présents, 1 absent, 0 incertain[\s\S]*?class="chevron[\s\S]*?<\/a>/);
		expect(moderateur).not.toContain('Voir le suivi');
		const agent = agir(pub({ type: 'evenement', evenement }));
		expect(agent).toMatch(/<p class="presents[^"]*">[\s\S]*?4 présents, 1 absent, 0 incertain/);
		expect(agent).not.toContain('#suivi');
		// Qui suit les activités du planning, sans modérer : la ligne y mène aussi.
		const titulaire = agir(pub({ type: 'evenement', evenement, droits: { modifier: false, supprimer: false, epingler: false, fermer: false, suivre: true } }));
		expect(titulaire).toMatch(/<a href="\/echanges\/vie\/1#suivi" class="presents[^"]*vers-suivi">/);
		expect(agir(pub({ type: 'annonce', priseDeConnaissance: { le: null, faites: 12, attendues: 38 } }))).not.toContain('#suivi');
		// Le chevron reste au bout du texte : ils passent à la ligne ensemble.
		expect(moderateur).toMatch(/<span class="compte[^"]*"><span class="doux[^"]*">4 présents, 1 absent, 0 incertain<\/span>[^]*?class="chevron[^]*?<\/svg>(<!--[^>]*-->)?<\/span>/);
		// Personne n'est attendu : le suivi reste accessible à qui le voit, rien pour les autres.
		const vide = { type: 'annonce' as const, priseDeConnaissance: { le: null, faites: 0, attendues: 0 } };
		expect(agir(pub({ ...vide, droits }))).toMatch(/<a href="\/echanges\/vie\/1#suivi" class="lecture vers-suivi[^"]*"><span class="doux[^"]*">Aucune confirmation attendue<\/span>/);
		expect(agir(pub(vide))).not.toContain('Aucune confirmation attendue');
	});

	it('bravo : « Applaudir » à la place de « J’aime » ; Gyro en victoire et confettis selon le niveau', () => {
		const bravo = pub({ type: 'bravo', jaime: 12 });
		const page = agir(bravo);
		expect(page).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Applaudir <span[^>]*>12<\/span>/);
		expect(page).not.toContain('J’aime');
		expect(page).toContain('Bravo !');
		expect(page).toContain('class="gyro');
		expect(page).toContain('class="confettis');
		const sobre = agir(bravo, 'sobre');
		expect(sobre).not.toContain('class="gyro');
		expect(sobre).not.toContain('class="confettis');
		expect(sobre).toContain('Applaudir');
		expect(html({ publications: [bravo] })).toContain('12 applaudissements');
		expect(agir(pub({ jaime: 1 }))).not.toContain('Applaudir');
	});

	it('Vivant : seul le premier bravo anime Gyro, une fois', () => {
		const page = agir(pub({ type: 'bravo' }), 'vivant');
		expect(page).toContain('a-saute');
		const deux = html({ publications: [pub({ id: 1, type: 'bravo' }), pub({ id: 2, type: 'bravo' })], estPersonne: true }, null, 'vivant');
		expect(deux.match(/a-saute/g)?.length).toBe(page.match(/a-saute/g)?.length);
		expect(deux.indexOf('a-saute')).toBeGreaterThan(-1);
		expect(deux.indexOf('a-saute')).toBeLessThan(deux.indexOf('id="publication-2"'));
		expect(agir(pub({ type: 'bravo' }), 'equilibre')).not.toContain('a-saute');
	});

	it('« Répondre en privé » à l’auteur, avec la publication (son identifiant, pas son texte) ; seulement si l’on a la messagerie et qu’on peut lui écrire', () => {
		const texte = `Qui peut me remplacer samedi ? ${'x'.repeat(200)}`;
		const publication = pub({ texte, auteur: { prenom: 'Alice', nom: 'Martin', couleur: null, role: null, ecrireA: 5 } });
		const avec = html({ messagerie: true, publications: [publication] });
		const lien = /<a[^>]*href="([^"]*)"[^>]*>Répondre en privé<\/a>/.exec(avec);
		expect(lien).not.toBeNull();
		expect(lien![0]).toContain('aria-label="Répondre en privé à Alice Martin"');
		// Un petit bouton du style de « Commenter », sur la même ligne, sans menu à ouvrir.
		expect(lien![0]).toMatch(/class="pilule publication-prive[^"]*"/);
		expect(avec).toMatch(/<div class="reactions[^"]*">[\s\S]*?>Commenter<\/a>[\s\S]*?>Répondre en privé<\/a>[\s\S]*?<\/div>/);
		const url = new URL(lien![1]!.replaceAll('&amp;', '&'), 'http://x');
		expect(url.pathname).toBe('/echanges/messages/a/5');
		expect(url.search).toBe(`?publication=${publication.id}`);
		expect(html({ messagerie: false, publications: [pub({ auteur: { prenom: 'Alice', nom: 'Martin', couleur: null, role: null, ecrireA: 5 } })] })).not.toContain('Répondre en privé');
		expect(html({ messagerie: true, publications: [pub()] })).not.toContain('Répondre en privé');
	});

	it('couper les notifications dans l’en-tête : un bouton à bascule, nommé, qui marche sans JavaScript ; absente sans fiche', () => {
		const actif = html({ coupe: false });
		expect(actif).toMatch(/<form[^>]*method="POST"[^>]*action="\?\/couper"[\s\S]*?<input type="hidden" name="oui" value="1"[\s\S]*?<button[^>]*aria-pressed="false"[^>]*>[\s\S]*?Couper les notifications de Vie du centre/);
		const coupe = html({ coupe: true });
		expect(coupe).toMatch(/name="oui" value="0"[\s\S]*?aria-pressed="true"/);
		expect(coupe).toContain('Coupées');
		expect(html({ coupe: null })).not.toContain('?/couper');
	});
});
