import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { PublicationVue } from '@gyro-caserne/socle';
import Page from './+page.svelte';

const publication: PublicationVue = {
	id: 7,
	cle: 'centre',
	auteur: { prenom: 'Chef', nom: 'Martin', couleur: null, role: 'Chef de centre', ecrireA: null },
	comite: null,
	type: 'annonce',
	texte: 'Note de service',
	creeLe: '2026-10-28T14:05:00',
	modifieeLe: null,
	modifieePar: null,
	epinglee: false,
	commentairesFermes: false,
	annulee: false,
	photos: [],
	pdf: null,
	jaime: 0,
	commentaires: 3,
	jaimeParMoi: false,
	evenement: null,
	sondage: null,
	priseDeConnaissance: { le: null, faites: 0, attendues: 3 },
	derniersCommentaires: [],
	droits: { modifier: true, supprimer: true, epingler: true, fermer: true, suivre: true }
};
const mur = { cle: 'centre', nom: 'Le centre', type: 'centre', peutPublier: true, peutReagir: true, peutModerer: true, lectureSeule: false };
const commentaires = ['Un', 'Deux', 'Trois'].map((texte, i) => ({ id: i + 1, auteur: { prenom: 'Alice', nom: 'Petit' }, texte, creeLe: '2026-10-28T15:00', supprimable: i === 0, photos: i === 1 ? [41, 42] : [] }));
const personne = (prenom: string) => ({ id: prenom.length, prenom, nom: 'Test' });
const html = (data: Record<string, unknown> = {}, form: unknown = null) =>
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	render(Page as any, { props: { data: { mur, publication, commentaires, suivi: null, equipes: [], estPersonne: true, ...data }, form } }).body;

describe('page d’une publication', () => {
	it('tous les commentaires, supprimables selon le droit, et le formulaire pour commenter', () => {
		const page = html();
		for (const texte of ['Un', 'Deux', 'Trois']) expect(page).toContain(`>${texte}<`);
		expect(page.match(/action="\?\/supprimerCommentaire"/g)).toHaveLength(1);
		expect(page).toContain('aria-label="Supprimer le commentaire de Alice Petit"');
		expect(page).toMatch(/<form[^>]*action="\?\/commenter"[^>]*id="commenter"|<form[^>]*id="commenter"[^>]*action="\?\/commenter"/);
		expect(page).toContain('name="texte"');
		expect(page).not.toContain('Voir les 3 commentaires');
		expect(page).toContain('href="/echanges/centre"');
	});

	it('photos d’un commentaire : en petit sous son texte, une galerie par commentaire ; le formulaire en prend 2', () => {
		const page = html();
		expect(page.match(/<ul class="commentaire-photos[^"]*" data-galerie=""/g)).toHaveLength(1);
		expect(page).toMatch(/<a href="\/echanges\/photo\/41" data-visionneuse[^>]*><img src="\/echanges\/photo\/41" alt="Photo 1 sur 2 du commentaire d’Alice Petit"/);
		expect(page).toContain('alt="Photo 2 sur 2 du commentaire d’Alice Petit"');
		expect(page).toMatch(/<form[^>]*action="\?\/commenter"[^>]*enctype="multipart\/form-data"|<form[^>]*enctype="multipart\/form-data"[^>]*action="\?\/commenter"/);
		expect(page).toMatch(/<input[^>]*id="commenter-photos"[^>]*name="photos"[^>]*type="file"[^>]*multiple/);
		expect(page).toContain('2 au plus. Elles sont réduites avant l’envoi.');
	});

	it('une personne d’un profil extérieur commente sans suggestions de mentions', () => {
		expect(html()).toContain('aria-autocomplete="list"');
		expect(html({ exterieur: true })).not.toContain('aria-autocomplete="list"');
	});

	it('cibles du focus après « Commenter » : chaque commentaire, puis le titre de la liste', () => {
		const page = html();
		for (const c of commentaires) expect(page).toMatch(new RegExp(`<li[^>]*id="commentaire-${c.id}"[^>]*tabindex="-1"`));
		expect(page).toMatch(/<h2 id="titre-commentaires" tabindex="-1"/);
	});

	it('commentaires fermés ou mur en lecture seule : pas de formulaire, un message', () => {
		const fermes = html({ publication: { ...publication, commentairesFermes: true } });
		expect(fermes).not.toContain('?/commenter');
		expect(fermes).toContain('Les commentaires sont fermés.');
		expect(html({ mur: { ...mur, lectureSeule: true } })).not.toContain('?/commenter');
	});

	it('mur ouvert en lecture seulement (profil extérieur) : confirmer l’annonce, sans aimer ni commenter', () => {
		const lecteur = html({ mur: { ...mur, peutPublier: false, peutReagir: false, peutModerer: false }, publication: { ...publication, droits: { modifier: false, supprimer: false, epingler: false, fermer: false, suivre: false } } });
		expect(lecteur).toContain('?/prendreConnaissance');
		expect(lecteur).not.toContain('?/aimer');
		expect(lecteur).not.toContain('?/commenter');
		expect(lecteur).toContain('Vous lisez ce mur sans y commenter.');
	});

	it('refus du commentaire : message et saisie gardée ; une seule zone annoncée', () => {
		const page = html({}, { cible: 'publication:7', message: 'Le commentaire ne peut pas dépasser 2 000 caractères.', valeurs: { texte: 'Mon avis' } });
		expect(page).toContain('Mon avis</textarea>');
		expect(page).toMatch(/role="alert">Le commentaire ne peut pas dépasser 2 000 caractères\.</);
		// Les champs à mentions ont chacun leur annonce des suggestions, à part.
		expect(page.match(/role="status"/g)).toHaveLength(1 + (page.match(/class="masque mentions-annonce/g) ?? []).length);
		expect(page.match(/role="alert"/g)).toHaveLength(1);
	});

	it('suivi de la prise de connaissance : nombres et noms', () => {
		const page = html({ suivi: { priseDeConnaissance: { faite: [personne('Alice'), personne('Bruno')], manquante: [personne('Chloé')] } } });
		expect(page).toContain('id="suivi"');
		expect(page).toContain('2 ont pris connaissance, 1 pas encore.');
		expect(page).toMatch(/<li[^>]*>Chloé Test<\/li>/);
		expect(page).toMatch(/<li[^>]*>Alice Test<\/li>\s*(<!--[^>]*-->\s*)*<li[^>]*>Bruno Test<\/li>/);
		expect(html({ suivi: { priseDeConnaissance: { faite: [personne('Alice')], manquante: [] } } })).toContain('1 a pris connaissance, personne d’autre n’est attendu.');
		expect(html()).not.toContain('id="suivi"');
		// La ligne de confirmation mène au suivi, plus bas sur la page.
		const annonce = html({ publication: { ...publication, type: 'annonce', priseDeConnaissance: { le: null, faites: 2, attendues: 3 } }, suivi: { priseDeConnaissance: { faite: [], manquante: [] } } });
		expect(annonce).toMatch(/<a href="#suivi" class="lecture[^"]*vers-suivi">[\s\S]*?2 sur 3 ont confirmé/);
	});

	it('suivi d’un événement : réponses par catégorie', () => {
		const page = html({ suivi: { evenement: { present: [personne('Alice')], absent: [], incertain: [personne('Bruno')], sans_reponse: [personne('Chloé'), personne('David')] } } });
		expect(page).toContain('Présents (1)');
		expect(page).toContain('Absents (0)');
		expect(page).toContain('Sans réponse (2)');
		expect(page).toMatch(/<li[^>]*>Chloé Test<\/li>\s*(<!--[^>]*-->\s*)*<li[^>]*>David Test<\/li>/);
		expect(page).toContain('personne');
	});

	it('relance dans le bloc Suivi : bouton, trace du jour, ou tout le monde a répondu ; rien si fermée', () => {
		const evenement = { present: [personne('Alice')], absent: [], incertain: [], sans_reponse: [personne('Chloé'), personne('David')] };
		const page = html({ suivi: { evenement, relance: { ouverte: true, aRelancer: 2, par: null } } });
		expect(page).toMatch(/<form[^>]*action="\?\/relancer"/);
		expect(page).toContain('name="id" value="7"');
		expect(page).toMatch(/Relancer<span class="masque[^"]*"> les 2 convoqués sans réponse<\/span>/);
		const faite = html({ suivi: { evenement, relance: { ouverte: true, aRelancer: 2, par: 'Marc Petit' } } });
		expect(faite).not.toContain('?/relancer');
		expect(faite).toMatch(/id="relance-faite"[^>]*tabindex="-1"[^>]*>Relancé aujourd’hui par Marc Petit</);
		const personneDAutre = html({ suivi: { evenement: { ...evenement, sans_reponse: [] }, relance: { ouverte: true, aRelancer: 0, par: null } } });
		expect(personneDAutre).not.toContain('?/relancer');
		expect(personneDAutre).toContain('Tout le monde a répondu');
		// Le seul sans réponse est celui qui regarde.
		const seul = html({ suivi: { evenement: { ...evenement, sans_reponse: [personne('Marc')] }, relance: { ouverte: true, aRelancer: 0, par: null } } });
		expect(seul).toContain('Personne d’autre à relancer');
		expect(seul).not.toContain('Tout le monde a répondu');
		// Le super administrateur n'a pas de fiche : il ne relance pas, il voit la trace.
		const duSuper = html({ estPersonne: false, suivi: { evenement, relance: { ouverte: true, aRelancer: 2, par: null } } });
		expect(duSuper).not.toContain('?/relancer');
		expect(html({ estPersonne: false, suivi: { evenement, relance: { ouverte: true, aRelancer: 2, par: 'Marc Petit' } } })).toContain('Relancé aujourd’hui par Marc Petit');
		const fermee = html({ suivi: { evenement, relance: { ouverte: false, aRelancer: 2, par: null } } });
		expect(fermee).not.toContain('?/relancer');
		expect(fermee).not.toContain('Tout le monde a répondu');
		expect(fermee).not.toContain('Relancé aujourd’hui');
	});

	it('suivi d’un sondage nominatif : chaque réponse avec ses noms ; hors événement, la relance à côté des sans-réponse', () => {
		const sondage = { reponses: ['Jeudi', 'Vendredi'], parReponse: [[], [personne('Alice')]], sansReponse: [personne('Bruno'), personne('Chloé')] };
		const page = html({ publication: { ...publication, priseDeConnaissance: null, sondage: { question: 'Quel soir ?', nominatif: true } }, suivi: { sondage, relance: { ouverte: true, aRelancer: 2, par: null } } });
		expect(page).toMatch(/<h3[^>]*>Sondage(<!--[^>]*-->)?<span class="masque[^"]*"> : Quel soir \?<\/span>/);
		expect(page).toMatch(/<dt[^>]*>Jeudi \(0\)<\/dt>\s*<dd[^>]*>(<!--[^>]*-->)?<p[^>]*>personne<\/p>/);
		expect(page).toMatch(/<dt[^>]*>Vendredi \(1\)<\/dt>\s*<dd[^>]*>(<!--[^>]*-->)?<ul class="noms[^"]*" role="list">(<!--[^>]*-->)?<li[^>]*>Alice Test<\/li>/);
		expect(page).toMatch(/Sans réponse \(2\)[\s\S]*?Relancer<span class="masque[^"]*"> les 2 personnes sans réponse/);
		// Sur un événement, la relance reste celle de la présence : pas une seconde fois sous le sondage.
		const evenement = { present: [], absent: [], incertain: [], sans_reponse: [personne('Bruno')] };
		const deux = html({ publication: { ...publication, priseDeConnaissance: null, sondage: { question: 'Petit-déjeuner ?', nominatif: true } }, suivi: { evenement, sondage, relance: { ouverte: true, aRelancer: 1, par: null } } });
		expect(deux.match(/action="\?\/relancer"/g)).toHaveLength(1);
	});

	it('plus de 5 noms : repliés derrière « Voir les N noms », le nombre et la relance en vue ; 5 ou moins, ouverts', () => {
		const six = ['Alice', 'Bruno', 'Chloé', 'David', 'Emma', 'Farid'].map(personne);
		const evenement = { present: six.slice(0, 2), absent: [], incertain: [], sans_reponse: six };
		const page = html({ suivi: { evenement, relance: { ouverte: true, aRelancer: 6, par: null } } });
		expect(page).toMatch(/Sans réponse \(6\)[\s\S]*?Relancer[\s\S]*?<details class="repli[^"]*"><summary[^>]*>Voir les 6 noms<\/summary>/);
		expect(page).not.toContain('Voir les 2 noms');
		// Deux présents : leurs noms tout de suite, sans dépliage.
		expect(page).toMatch(/Présents \(2\)<\/dt>(<!--[^>]*-->|\s)*<dd[^>]*>(<!--[^>]*-->)*<ul class="noms/);
		// La prise de connaissance, déjà repliée, ne se replie pas deux fois.
		expect(html({ suivi: { priseDeConnaissance: { faite: six, manquante: [] } } })).not.toContain('Voir les 6 noms');
	});

	it('« Gérer la publication » en bas de la page, pour qui en a le droit : épingler, fermer les commentaires, modifier, supprimer', () => {
		const page = html();
		const debut = page.indexOf('id="gerer-publication"');
		expect(debut).toBeGreaterThan(page.indexOf('id="titre-commentaires"'));
		const bloc = page.slice(debut);
		expect(bloc).toMatch(/<h2 id="titre-gerer"[^>]*>Gérer la publication<\/h2>/);
		expect(bloc).toMatch(/action="\?\/epingler"[\s\S]*?>Épingler</);
		expect(bloc).toMatch(/action="\?\/fermerCommentaires"[\s\S]*?>Fermer les commentaires</);
		expect(bloc).toMatch(/<summary[^>]*>Modifier le texte<\/summary>[\s\S]*?action="\?\/modifier"[\s\S]*?name="texte"/);
		// Grave : replié, ce qui sera perdu, « Je confirme », un bouton en contour rouge qui nomme son objet.
		expect(bloc).toMatch(/<details class="repli[^"]*"[^>]*><summary[^>]*>Supprimer la publication<\/summary>[\s\S]*?action="\?\/supprimer"/);
		expect(bloc).toContain('La publication, ses photos et ses commentaires seront supprimés.');
		expect(bloc).toMatch(/<input type="checkbox" name="confirmation" value="oui"[^>]*\/> Je confirme/);
		expect(bloc).toMatch(/class="[^"]*grave[^"]*"[^>]*>(<!---->)?Supprimer la publication(<!---->)?<\/button>/);
		// Un geste par droit.
		const lecteur = html({ publication: { ...publication, droits: { modifier: false, supprimer: false, epingler: false, fermer: false, suivre: false } } });
		expect(lecteur).not.toContain('Gérer la publication');
		const auteur = html({ publication: { ...publication, droits: { modifier: true, supprimer: true, epingler: false, fermer: true, suivre: true } } });
		expect(auteur).not.toContain('?/epingler');
		expect(auteur).toContain('?/modifier');
		// Le libellé suit l'état.
		expect(html({ publication: { ...publication, epinglee: true, commentairesFermes: true } })).toMatch(/Retirer l’épingle[\s\S]*Rouvrir les commentaires|Rouvrir les commentaires[\s\S]*Retirer l’épingle/);
	});

	it('suppression refusée faute de « Je confirme » : le message à côté du bouton, replié ouvert', () => {
		const page = html({}, { cible: 'supprimer', message: 'Cochez « Je confirme » pour supprimer la publication.' });
		expect(page).toMatch(/<details class="repli[^"]*" open[^>]*><summary[^>]*>Supprimer la publication<\/summary>[\s\S]*?Je confirme[\s\S]*?Cochez « Je confirme » pour supprimer la publication\.[\s\S]*?>(<!---->)?Supprimer la publication(<!---->)?<\/button>/);
	});

	it('les retours des gestes de gestion s’affichent dans « Gérer la publication », pas en haut de la carte', () => {
		const page = html({}, { cible: 'gerer', succes: 'Publication épinglée.' });
		const bloc = page.slice(page.indexOf('id="gerer-publication"'));
		expect(bloc).toMatch(/<p class="gerer-retour[^"]*">Publication épinglée\.<\/p>/);
		expect(page.slice(0, page.indexOf('id="gerer-publication"'))).not.toMatch(/<p class="succes/);
		const refus = html({}, { cible: 'gerer', message: 'Dix publications sont déjà épinglées. Désépinglez-en une d’abord' });
		expect(refus.slice(refus.indexOf('id="gerer-publication"'))).toMatch(/<p class="gerer-retour echec[^"]*">Dix publications/);
	});

	it('gestes de gestion et suppression sans rechargement ; supprimée, l’entrée d’historique est remplacée (le retour ne mène pas à une page disparue)', () => {
		const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
		expect(source).toMatch(/action="\?\/supprimer" class="formulaire" use:enhance=\{surSuppressionPublication\}/);
		expect(source).toMatch(/goto\(result\.location, \{ replaceState: true, invalidateAll: true \}\)/);
		for (const action of ['epingler', 'fermerCommentaires', 'modifier']) expect(source, action).toMatch(new RegExp(`action="\\?/${action}"[^>]*use:enhance=`));
	});

	it('« Répondre en privé » reste sur la page de la publication', () => {
		const page = html({ messagerie: true, publication: { ...publication, auteur: { ...publication.auteur, ecrireA: 5 } } });
		expect(page).toMatch(/<a[^>]*class="pilule publication-prive[^"]*"[^>]*>Répondre en privé<\/a>/);
	});
});
