import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { ICONES_ROLES } from '#lib/ui/icones-roles.ts';

vi.mock('$app/forms', () => ({ enhance: () => ({}) }));
const { default: Page } = await import('./+page.svelte');
const { default: source } = await import('./+page.svelte?raw');

const html = (data: Record<string, unknown>) =>
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	render(Page as any, { props: { data: { lignes: [], nonLues: 0, aujourdhui: '2026-10-31', signalements: [], aValider: 0, ...data } } }).body;

// Une ligne non lue passe par /notifications/ouvrir, qui la marque lue puis mène à sa page ; une ligne lue y mène tout droit.
const ouvre = (genre: string, id: number, vers: string) => `/notifications/ouvrir?${new URLSearchParams({ genre, id: String(id), vers })}`.replaceAll('&', '&amp;');

describe('page des notifications', () => {
	it('rien de reçu : une phrase, pas de liste vide, pas de « Tout marquer comme lu »', () => {
		const page = html({});
		expect(page).toMatch(/<h1[^>]*>Notifications<\/h1>/);
		expect(page).toContain('Rien de nouveau pour vous.');
		expect(page).toMatch(/<a[^>]*href="\/echanges"[^>]*>Voir les échanges<\/a>/);
		expect(page).not.toContain('<ul');
		expect(page).not.toContain('?/toutLu');
	});

	const ligne = (l: Record<string, unknown>) => ({ id: 1, type: 'publication', cle: 'centre', nomMur: 'Le centre', publicationId: 10, auteur: { prenom: 'Élodie', nom: 'Martin', couleur: '#c2185b' }, extrait: 'Manœuvre samedi', creeLe: '2026-10-31T09:00', lue: false, ...l });

	it('le fil groupé « Aujourd’hui » puis « Plus tôt », chaque ligne vers sa publication ; les non lues dites et marquées', () => {
		const page = html({
			nonLues: 1,
			lignes: [
				ligne({}),
				ligne({ id: 2, type: 'commentaire', cle: 'vie', nomMur: 'Vie du centre', publicationId: 11, extrait: 'Bravo', creeLe: '2026-10-29T18:00', lue: true, auteur: { prenom: 'Romain', nom: 'Petit', couleur: null } })
			]
		});
		expect(page).toMatch(/<h2[^>]*>Aujourd’hui<\/h2>[\s\S]*Élodie Martin[\s\S]*<h2[^>]*>Plus tôt<\/h2>[\s\S]*Romain Petit/);
		expect(page).toContain(`href="${ouvre('publication', 1, '/echanges/centre/10')}"`);
		expect(page).toMatch(/<a[^>]*>[\s\S]*?Élodie Martin a publié dans Le centre[\s\S]*?Manœuvre samedi[\s\S]*?<\/a>/);
		expect(page).toMatch(/<a[^>]*href="\/echanges\/vie\/11"[^>]*>[\s\S]*?Romain Petit a commenté votre publication[\s\S]*?Bravo/);
		expect(page).toMatch(/class="visage[^"]*"[^>]*style="background: #c2185b;/);
		// Non lue : écrit pour les lecteurs d'écran, pas seulement montré.
		expect(page).toMatch(/non-lue[\s\S]*?<span class="masque[^"]*">Non lu, <\/span>[\s\S]*?Élodie Martin/);
		expect(page.match(/Non lu, /g)).toHaveLength(1);
		expect(page).toMatch(/<form[^>]*method="POST"[^>]*action="\?\/toutLu"[\s\S]*?Tout marquer comme lu/);
		expect(page).toContain('1 notification non lue.');
	});

	it('une relance : le visage de qui relance et sa phrase, vers la publication', () => {
		const page = html({ lignes: [ligne({ id: 5, type: 'relance', publicationId: 12, auteur: { prenom: 'Marc', nom: 'Petit', couleur: null }, phrase: 'Marc Petit vous demande de répondre à la manœuvre du dimanche 13 décembre.', extrait: 'Manœuvre Incendie' })] });
		expect(page).toContain(`href="${ouvre('relance', 5, '/echanges/centre/12')}"`);
		expect(page).toMatch(/Marc Petit vous demande de répondre à la manœuvre du dimanche 13 décembre\.[\s\S]*?Manœuvre Incendie/);
		expect(page).not.toContain('a publié dans');
		expect(page).toContain('class="visage');
	});

	it('une mention : le visage de qui mentionne et sa phrase, vers la publication', () => {
		const page = html({ lignes: [ligne({ id: 6, type: 'mention', publicationId: 12, auteur: { prenom: 'Marc', nom: 'Petit', couleur: null }, phrase: 'Marc Petit vous a mentionné', extrait: 'Merci @Élodie Martin' })] });
		expect(page).toContain(`href="${ouvre('mention', 6, '/echanges/centre/12')}"`);
		expect(page).toMatch(/Marc Petit vous a mentionné[\s\S]*?Merci @Élodie Martin/);
		expect(page).not.toContain('a publié dans');
		// Dans un commentaire : la ligne mène au commentaire.
		const commentaire = html({ lignes: [ligne({ id: 7, type: 'mention', publicationId: 12, commentaireId: 40, auteur: { prenom: 'Marc', nom: 'Petit', couleur: null }, phrase: 'Marc Petit vous a mentionné (Le centre)', extrait: 'Vu' })] });
		expect(commentaire).toContain(`href="${ouvre('mention', 7, '/echanges/centre/12#commentaire-40')}"`);
		expect(commentaire).toContain('Marc Petit vous a mentionné (Le centre)');
	});

	it('une publication au nom d’un comité : son icône et « Amicale a publié dans Vie du centre »', () => {
		const page = html({ lignes: [ligne({ cle: 'vie', nomMur: 'Vie du centre', comite: { nom: 'Amicale', icone: 'coeur' } })] });
		expect(page).toContain('Amicale a publié dans Vie du centre');
		expect(page).not.toContain('Élodie Martin');
		expect(page).toMatch(/class="pictogramme[^"]*" aria-hidden="true"><svg[^>]*><path d="M12 20/);
		expect(page).not.toContain('class="visage');
	});

	it('une publication du planning : l’icône du calendrier et « Planning », jamais d’initiales', () => {
		const page = html({ lignes: [ligne({ auteur: { prenom: 'Planning', nom: '', couleur: null, appli: true }, extrait: 'Manœuvre : Feux' })] });
		expect(page).toContain('Planning a publié dans Le centre');
		expect(page).toMatch(/class="pictogramme[^"]*" aria-hidden="true"><svg[^>]*><path d="M4 6h16v14H4z/);
		expect(page).not.toContain('class="visage');
	});

	it('le suivi du centre : une seule ligne, vers /suivi, avec le nombre de nouveautés ; rien sans nouveauté', () => {
		const page = html({ suivi: 12 });
		expect(page).toMatch(/<a[^>]*href="\/suivi"[^>]*>[\s\S]*?Suivi du centre : 12 nouveautés depuis votre dernière visite/);
		expect(page.match(/href="\/suivi"/g)).toHaveLength(1);
		expect(page).not.toContain('Rien de nouveau pour vous.');
		expect(html({ suivi: 1 })).toContain('Suivi du centre : 1 nouveauté depuis votre dernière visite');
		expect(html({ suivi: 0 })).not.toContain('href="/suivi"');
	});

	it('une nomination : « Vous êtes nommé … », le périmètre, vers la fiche de l’agent', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 4, type: 'nomination', titre: 'Vous êtes nommé Chef de garde', texte: 'Équipe 2, par Claire Martin', url: '/agents/7', creeLe: '2026-10-31T09:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('nomination', 4, '/agents/7')}"`);
		expect(page).toMatch(/Non lu, [\s\S]*?Vous êtes nommé Chef de garde[\s\S]*?Équipe 2, par Claire Martin/);
	});

	it('l’ancienneté : une félicitation, ou un palier dans 30 jours pour le chef ; l’icône de la médaille', () => {
		const page = html({ nonLues: 2, lignes: [{ id: 8, type: 'anciennete', titre: '10 ans de service', texte: 'Claire Martin vous félicite pour vos 10 ans de service.', url: '/', creeLe: '2026-12-12T09:00', lue: false }, { id: 9, type: 'anciennete', titre: 'Palier d’ancienneté dans 30 jours', texte: 'Dans 30 jours, le 12 décembre, Thomas Agent atteint 10 ans de service.', url: '/agents/7', creeLe: '2026-11-12T08:00', lue: true }] });
		expect(page).toContain(`href="${ouvre('anciennete', 8, '/')}"`);
		expect(page).toContain('href="/agents/7"');
		expect(page).toMatch(/Non lu, [\s\S]*?10 ans de service[\s\S]*?Claire Martin vous félicite pour vos 10 ans de service\./);
		expect(page).toContain('Dans 30 jours, le 12 décembre, Thomas Agent atteint 10 ans de service.');
	});

	it('non lue : le point, « Non lu, » écrit pour les lecteurs d’écran et le titre en gras ; pas de bande à gauche', () => {
		expect(html({ nonLues: 1, lignes: [ligne({})] })).toMatch(/class="ligne[^"]*non-lue[\s\S]*?Non lu, [\s\S]*?<span class="point[^"]*" aria-hidden="true">/);
		expect(source).toMatch(/\.non-lue \.quoi \{\s*font-weight: 700;/);
		expect(source).not.toMatch(/\.non-lue \{[^}]*(box-shadow|border-left)/);
	});

	it('un avis de réservation : vers « Mes réservations », ce qui a été décidé, la période et le motif', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 5, type: 'reservation', reservationId: 9, quoi: 'refusee', ressource: 'Bancs', periode: 'du 12 au 13 nov.', motif: 'Déjà prêtés', creeLe: '2026-10-31T09:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('reservation', 5, '/reservations/miennes#reservation-9')}"`);
		expect(page).toMatch(/<a[^>]*>[\s\S]*?Non lu, [\s\S]*?Demande refusée \(Bancs\)[\s\S]*?du 12 au 13 nov\. \(Déjà prêtés\)[\s\S]*?<\/a>/);
	});

	it('un avis de remplacement : vers la demande, son titre et ses périodes ; les remplacements à valider en tête', () => {
		const page = html({ nonLues: 1, remplacementsAValider: 1, lignes: [{ id: 3, type: 'remplacement', demandeId: 8, quoi: 'recue', titre: 'Demande de remplacement', texte: 'Alice Test, nuit du lundi 9 novembre', creeLe: '2026-10-31T09:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('remplacement', 3, '/remplacements/8')}"`);
		expect(page).toMatch(/<a[^>]*>[\s\S]*?Non lu, [\s\S]*?Demande de remplacement[\s\S]*?Alice Test, nuit du lundi 9 novembre/);
		expect(page).toMatch(/<a[^>]*href="\/remplacements\?onglet=a-valider"[^>]*>[\s\S]*?1 remplacement à valider/);
	});

	it('une demande reçue puis tranchée : son issue à côté du titre, par une pastille neutre, et lue', () => {
		const page = html({ nonLues: 0, lignes: [{ id: 3, type: 'remplacement', demandeId: 8, quoi: 'recue', titre: 'Demande de remplacement', texte: 'Alice Test, nuit du lundi 9 novembre', issue: 'Annulée', creeLe: '2026-10-31T09:00', lue: true }] });
		expect(page).toContain('href="/remplacements/8"');
		expect(page).toMatch(/Demande de remplacement[\s\S]{0,120}<span class="pastille[^"]*"[^>]*neutre[^>]*>(<!---->)?Annulée/);
		expect(page).not.toContain('Non lu, ');
	});

	it('un avis de l’été : vers son lien, son titre et son texte', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 4, type: 'ete', quoi: 'rappel', titre: 'Vos vacances d’été', texte: 'Donnez vos vacances d’été avant le 15/05/2027.', url: '/moi/vacances', creeLe: '2027-04-15T08:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('ete', 4, '/moi/vacances')}"`);
		expect(page).toMatch(/<a[^>]*>[\s\S]*?Non lu, [\s\S]*?Vos vacances d’été[\s\S]*?avant le 15\/05\/2027/);
	});

	it('un avis d’anomalie : vers l’anomalie, son titre et son texte', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 5, type: 'anomalie', titre: 'Treuil HS (VTU)', texte: 'Prise en charge par Rémi Fictif', url: '/engins/anomalies/3', creeLe: '2026-10-30T18:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('anomalie', 5, '/engins/anomalies/3')}"`);
		expect(page).toMatch(/<a[^>]*>[\s\S]*?Non lu, [\s\S]*?Treuil HS \(VTU\)[\s\S]*?Prise en charge par Rémi Fictif/);
	});

	it('un avis de demande à un référent : vers la demande, avec la boîte à outils, son titre et son texte', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 7, type: 'demande', titre: 'Question de Paul Martin', texte: 'Quelle taille ?', url: '/demandes/3', creeLe: '2026-11-23T10:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('demande', 7, '/demandes/3')}"`);
		expect(page).toContain('Question de Paul Martin');
		expect(page).toContain(ICONES_ROLES.outils);
	});

	it('un avis d’habillement repris : une demande comme les autres, vers sa nouvelle adresse', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 6, type: 'demande', titre: 'Question sur votre demande', texte: 'Rémi Fictif : Quelle taille ?', url: '/demandes/2', creeLe: '2026-11-08T10:00', lue: false }] });
		expect(page).toContain(`href="${ouvre('demande', 6, '/demandes/2')}"`);
		expect(page).toMatch(/<a[^>]*>[\s\S]*?Non lu, [\s\S]*?Question sur votre demande[\s\S]*?Rémi Fictif : Quelle taille \?/);
	});

	it('un souhait d’anniversaire : le visage du collègue, sa phrase, vers l’accueil', () => {
		const page = html({ nonLues: 1, lignes: [{ id: 9, type: 'anniversaire', auteur: { prenom: 'Paul', nom: 'Martin', couleur: '#1565c0' }, creeLe: '2026-10-31T09:15', lue: false }] });
		expect(page).toContain(`href="${ouvre('anniversaire', 9, '/')}"`);
		expect(page).toMatch(/class="visage[^"]*"[^>]*style="background: #1565c0;/);
		expect(page).toMatch(/Non lu, [\s\S]*?Paul Martin vous souhaite un joyeux anniversaire 🎂/);
	});

	it('des demandes de réservation à trancher : une rangée en tête, vers « À valider »', () => {
		const page = html({ aValider: 2 });
		expect(page).toMatch(/<a[^>]*href="\/reservations\/a-valider"[^>]*>[\s\S]*?2 demandes de réservation à valider/);
		expect(page).not.toContain('Rien de nouveau');
		expect(html({ aValider: 1 })).toContain('1 demande de réservation à valider');
	});

	it('tout lu : plus de bouton « Tout marquer comme lu »', () => {
		const page = html({ lignes: [ligne({ lue: true })] });
		expect(page).not.toContain('?/toutLu');
		expect(page).toContain('Tout est lu.');
	});

	it('un signalement : le texte copié, ses photos, l’auteur, la date et qui a signalé ; « Retirer le message » et « Classer »', () => {
		const page = html({
			signalements: [
				{ id: 7, le: '2026-10-29T10:05', par: { id: 2, prenom: 'Alice', nom: 'Martin' }, auteur: { id: 3, prenom: 'Bruno', nom: 'Petit' }, envoye_le: '2026-10-29T10:00', texte: 'Texte grave', photos: [41, 42], retirable: true }
			]
		});
		expect(page).not.toContain('Rien de nouveau');
		expect(page).toMatch(/<h2[^>]*>Messages signalés<\/h2>/);
		expect(page).toContain('Seul le message signalé vous est transmis');
		expect(page).toMatch(/<blockquote[^>]*>[\s\S]*Texte grave[\s\S]*<\/blockquote>/);
		expect(page).toContain('Bruno Petit');
		expect(page).toContain('jeudi 29 oct., 10 h');
		expect(page).toContain('Signalé par Alice Martin');
		expect(page).toContain('src="/notifications/signalements/7/photo/41"');
		expect(page).toContain('src="/notifications/signalements/7/photo/42"');
		expect(page).toMatch(/alt="Photo 1 sur 2 du message signalé"/);
		// Sans JavaScript, « Retirer le message » est un lien qui ouvre la confirmation dans la carte.
		expect(page).toMatch(/<a[^>]*href="\?retirer=7"[^>]*>Retirer le message<span class="masque[^"]*"> de Bruno Petit<\/span>/);
		expect(page).not.toContain('action="?/retirer"');
		expect(page).toMatch(/<form[^>]*method="POST"[^>]*action="\?\/classer"[\s\S]*?name="id" value="7"[\s\S]*?Classer<span class="masque[^"]*"> le signalement du message de Bruno Petit<\/span>/);
	});

	it('un message déjà supprimé par son auteur : seulement « Classer », et la raison écrite', () => {
		const page = html({
			signalements: [{ id: 8, le: '2026-10-29T10:05', par: { id: 2, prenom: 'Alice', nom: 'Martin' }, auteur: { id: 3, prenom: 'Bruno', nom: 'Petit' }, envoye_le: '2026-10-29T10:00', texte: '', photos: [], retirable: false }]
		});
		expect(page).not.toContain('?/retirer');
		expect(page).toContain('?/classer');
		expect(page).toContain('Ce message n’est plus dans la conversation. Il ne reste qu’à classer le signalement.');
		expect(page).toContain('Sans texte');
	});

	it('?retirer=<id> : la confirmation dans la carte, « Annuler » d’abord, puis le formulaire qui retire', () => {
		const signale = { id: 7, le: '2026-10-29T10:05', par: { id: 2, prenom: 'Alice', nom: 'Martin' }, auteur: { id: 3, prenom: 'Bruno', nom: 'Petit' }, envoye_le: '2026-10-29T10:00', texte: 'Texte grave', photos: [], retirable: true };
		const page = html({ signalements: [signale], confirmer: 7 });
		const carte = page.slice(page.indexOf('<li class="signalement'));
		expect(carte).toMatch(/Retirer ce message \?/);
		expect(carte).toMatch(/<a[^>]*href="\/notifications"[^>]*>Annuler<\/a>[\s\S]*?<form[^>]*method="POST"[^>]*action="\?\/retirer"[\s\S]*?name="id" value="7"[\s\S]*?>Retirer<\/button>/);
		expect(carte).not.toContain('href="?retirer=7"');
		// Un autre identifiant : rien ne s'ouvre.
		expect(html({ signalements: [signale], confirmer: 9 })).not.toContain('Retirer ce message ?');
	});
});
