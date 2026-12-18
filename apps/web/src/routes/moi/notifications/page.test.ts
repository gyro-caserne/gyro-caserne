import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import Page from './+page.svelte';
import CeTelephone, { issue } from './CeTelephone.svelte';

/* eslint-disable @typescript-eslint/no-explicit-any */
const html = (data: Record<string, unknown>, form: unknown = null) => render(Page as any, { props: { data: { clePublique: 'BPub', tout: false, coupes: [], appareils: 0, urgences: null, courriel: null, renfort: null, sujets: { remplacements: true, mentions: true, engins: true, demandes: true, planning: true, vie: false }, ...data }, form } }).body;
const telephone = (etat: string, appareils = 0, echec: string | null = null) => render(CeTelephone as any, { props: { etat, appareils, echec, activer: () => {}, desactiver: () => {} } }).body;

describe('page Mes notifications', () => {
	it('« Tout couper » : un interrupteur qui dit son état, dans un formulaire qui marche sans JavaScript', () => {
		expect(html({})).toMatch(/<form[^>]*method="POST"[^>]*action="\?\/toutCouper"[\s\S]*?<input type="checkbox" role="switch" name="oui" value="1"(?![^>]*checked)[^>]*>[\s\S]*?Enregistrer/);
		expect(html({ tout: true })).toMatch(/action="\?\/toutCouper"[\s\S]*?role="switch" name="oui" value="1"[^>]*checked/);
		expect(html({})).toContain('La cloche de l’appli montre toujours tout.');
	});

	it('pour le chef et l’adjoint : « Urgences du centre » en premier, expliquées, avec leur interrupteur ; pas pour un agent', () => {
		const page = html({ urgences: true });
		expect(page).toMatch(/Urgences du centre[\s\S]*Ce téléphone[\s\S]*Tout couper/);
		expect(page).toContain('engin indisponible');
		expect(page).toMatch(/<form[^>]*action="\?\/urgences"[\s\S]*?Recevoir les urgences[\s\S]*?role="switch" name="oui" value="1"[^>]*checked/);
		expect(html({ urgences: false })).toMatch(/action="\?\/urgences"[\s\S]*?role="switch" name="oui" value="1"(?![^>]*checked)[^>]*>/);
		expect(html({})).not.toContain('Urgences du centre');
	});

	it('chaque interrupteur passe par le composant commun, sa description reliée', () => {
		const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
		expect(source.match(/<Interrupteur /g)).toHaveLength(5);
		expect(source).not.toContain('role="switch"');
		expect(html({ urgences: true })).toMatch(/aria-describedby="[^"]+-aide"/);
	});

	it('« Par sujet » : un interrupteur par sujet, coché quand il sonne au téléphone ; la cloche garde tout ; les urgences à part', () => {
		const page = html({ urgences: true });
		expect(page).toMatch(/Ce téléphone[\s\S]*Par sujet[\s\S]*Tout couper/);
		for (const [sujet, libelle] of [['remplacements', 'Remplacements'], ['mentions', 'Mentions'], ['engins', 'Engins'], ['demandes', 'Demandes aux référents'], ['planning', 'Planning'], ['vie', 'Anniversaires et nominations']])
			expect(page, sujet).toMatch(new RegExp(`action="\\?/sujet"[^>]*>(<!---->)?\\s*<input type="hidden" name="sujet" value="${sujet}"[\\s\\S]*?${libelle}`));
		expect(page).toMatch(/value="vie"[\s\S]*?role="switch" name="oui" value="1"(?![^>]*checked)[^>]*>/);
		expect(page).toMatch(/value="planning"[\s\S]*?role="switch" name="oui" value="1"[^>]*checked/);
		expect(page).toContain('Coupé, un sujet ne sonne plus au téléphone. Il reste dans la cloche.');
		expect(page).toContain('Les urgences du centre ne se coupent pas ici.');
		expect(html({})).not.toContain('Les urgences du centre ne se coupent pas ici.');
	});

	it('« Tout couper » coupe aussi les urgences : l’écran prévient le chef', () => {
		expect(html({ urgences: true, tout: true })).toContain('Vous ne recevrez plus les urgences du centre (engin indisponible…)');
		expect(html({ urgences: true })).not.toContain('Vous ne recevrez plus les urgences');
		expect(html({ tout: true })).not.toContain('Vous ne recevrez plus les urgences');
	});

	it('« Recevoir les demandes par e-mail » pour qui tient un rôle, coché par défaut ; pas pour les autres', () => {
		expect(html({ courriel: true })).toMatch(/<form[^>]*action="\?\/courriel"[\s\S]*?Recevoir les demandes par e-mail[\s\S]*?role="switch" name="oui" value="1"[^>]*checked/);
		expect(html({ courriel: false })).toMatch(/action="\?\/courriel"[\s\S]*?role="switch" name="oui" value="1"(?![^>]*checked)[^>]*>/);
		expect(html({})).not.toContain('Recevoir les demandes par e-mail');
	});

	it('les lieux coupés, chacun avec « Réactiver » nommé ; rien de coupé : comment couper', () => {
		const page = html({ coupes: [{ lieu: 'mur:equipe:2', nom: 'Équipe 2' }, { lieu: 'conversation:5', nom: 'Pot de départ' }] });
		expect(page).toMatch(/Équipe 2[\s\S]*?<input type="hidden" name="lieu" value="mur:equipe:2"[\s\S]*?Réactiver<span class="masque[^"]*"> Équipe 2<\/span>/);
		expect(page).toContain('Pot de départ');
		expect(html({})).toContain('Rien n’est coupé.');
	});

	it('sans clés VAPID : les notifications au téléphone ne sont pas encore en place', () => {
		expect(html({ clePublique: null })).toContain('pas encore en place pour ce centre');
	});

	it('ce téléphone, selon son état', () => {
		expect(telephone('inactif')).toMatch(/<button[^>]*>(<!---->)?Activer sur ce téléphone(<!---->)?<\/button>/);
		expect(telephone('actif', 2)).toMatch(/Activées sur ce téléphone[\s\S]*Désactiver sur ce téléphone/);
		expect(telephone('actif', 2)).toContain('2 appareils');
		const iphone = telephone('ios-a-installer');
		expect(iphone).toMatch(/<ol[\s\S]*Partager[\s\S]*Sur l’écran d’accueil[\s\S]*depuis son icône[\s\S]*<\/ol>/);
		expect(telephone('refuse')).toContain('bloquées');
		expect(telephone('indisponible')).toContain('ne reçoit pas les notifications');
	});

	it('ce téléphone, après un échec : un message par cas qui dit quoi faire, annoncé, et « Réessayer »', () => {
		const messages: [string, string][] = [
			['sans-reponse', 'Le téléphone n’a pas affiché la demande, ou elle attend encore votre réponse. Regardez la petite cloche dans la barre d’adresse, ou autorisez les notifications du navigateur dans les réglages du téléphone, puis réessayez.'],
			['service', 'Le service de notifications du téléphone ne répond pas. Vérifiez la connexion, l’économie de données et les restrictions de batterie du navigateur, puis réessayez.'],
			['serveur', 'L’appli n’a pas pu enregistrer ce téléphone. Réessayez dans un instant.'],
			['autre', 'L’activation n’a pas abouti. Réessayez dans un instant.']
		];
		expect(telephone('refuse', 0, 'refuse')).toMatch(/role="alert"[^>]*>Les notifications sont refusées sur ce téléphone\.</);
		expect(telephone('actif', 0, 'desactivation')).toMatch(/Désactiver sur ce téléphone[\s\S]*role="alert"[^>]*>La désactivation n’a pas abouti\. Réessayez dans un instant\.</);
		for (const [echec, message] of messages) {
			const ecran = telephone('inactif', 0, echec);
			expect(ecran, echec).toMatch(new RegExp(`role="alert"[^>]*>${message.replace(/[.()]/g, '\\$&')}<`));
			expect(ecran, echec).toMatch(/<button[^>]*>(<!---->)?Réessayer(<!---->)?<\/button>/);
			expect(ecran, echec).not.toContain('Activer sur ce téléphone');
		}
		expect(telephone('inactif')).toMatch(/role="alert"[^>]*><\/p>/);
		expect(telephone('en-cours')).toMatch(/<button[^>]*disabled[^>]*>(<!---->)?Activation en cours/);
		expect(telephone('desactivation-en-cours')).toMatch(/<button[^>]*disabled[^>]*>(<!---->)?Désactivation en cours/);
		expect(telephone('desactivation-en-cours')).not.toContain('Activation en cours');
	});

	it('la demande tarde : la marche à suivre s’affiche pendant qu’on attend encore', () => {
		const rendu = (props: Record<string, unknown>) => render(CeTelephone as any, { props: { etat: 'en-cours', appareils: 0, activer: () => {}, desactiver: () => {}, ...props } }).body;
		expect(rendu({})).not.toContain('n’apparaît pas');
		expect(rendu({ attente: true })).toMatch(/Activation en cours[\s\S]*role="status"[^>]*>[\s\S]*La demande n’apparaît pas \? Autorisez les notifications du navigateur dans les réglages du téléphone\. L’appli attend encore votre réponse\./);
	});

	it('sur Samsung, appli installée : passer par Samsung Internet, en étapes, avec l’adresse de l’appli', () => {
		const rendu = (props: Record<string, unknown>) => render(CeTelephone as any, { props: { appareils: 0, activer: () => {}, desactiver: () => {}, samsung: true, adresse: 'https://caserne.example', ...props } }).body;
		const etapes = /Sur Samsung, la demande reste parfois cachée dans l’appli installée\.[\s\S]*<ol[\s\S]*Samsung Internet[\s\S]*https:\/\/caserne\.example[\s\S]*Activer sur ce téléphone[\s\S]*<\/ol>/;
		expect(rendu({ etat: 'en-cours', attente: true })).toMatch(etapes);
		expect(rendu({ etat: 'inactif', echec: 'sans-reponse' })).toMatch(etapes);
		expect(rendu({ etat: 'inactif', echec: 'service' })).not.toMatch(etapes);
	});

	it('après l’appui : l’état et l’échec à montrer, le bouton jamais laissé « en cours »', () => {
		expect(issue('actif', 'inactif')).toEqual({ etat: 'actif', echec: null });
		expect(issue('inactif', 'actif')).toEqual({ etat: 'inactif', echec: null });
		for (const e of ['sans-reponse', 'service', 'serveur'] as const) expect(issue(e, 'inactif')).toEqual({ etat: 'inactif', echec: e });
		expect(issue('serveur', 'refuse')).toEqual({ etat: 'inactif', echec: 'serveur' });
		expect(issue('refuse', 'refuse')).toEqual({ etat: 'refuse', echec: 'refuse' });
		expect(issue('indisponible', 'inactif')).toEqual({ etat: 'indisponible', echec: null });
		// Une erreur imprévue : retour à l'état d'avant, avec le bon message.
		expect(issue(null, 'inactif')).toEqual({ etat: 'inactif', echec: 'autre' });
		expect(issue(null, 'actif')).toEqual({ etat: 'actif', echec: 'desactivation' });
	});

	it('ce téléphone, refusé : le message existant et « Réessayer », une fois les réglages changés', () => {
		expect(telephone('refuse')).toMatch(/bloquées[\s\S]*<button[^>]*>(<!---->)?Réessayer(<!---->)?<\/button>/);
	});
});

describe('appli installable', () => {
	it('le manifeste : ce que Chrome exige pour proposer l’installation (nom, plein écran, adresse de départ, icônes 192 et 512, couleurs)', () => {
		const manifeste = JSON.parse(readFileSync(new URL('../../../../static/manifest.webmanifest', import.meta.url), 'utf8'));
		expect(manifeste).toMatchObject({ id: '/', name: 'Gyro Caserne', short_name: 'Gyro Caserne', start_url: '/', scope: '/', display: 'standalone', lang: 'fr', theme_color: expect.stringMatching(/^#/), background_color: expect.stringMatching(/^#/) });
		for (const taille of ['192x192', '512x512']) expect(manifeste.icons.some((i: { sizes: string; type: string }) => i.sizes === taille && i.type === 'image/png'), taille).toBe(true);
		for (const icone of manifeste.icons) expect(readFileSync(new URL(`../../../../static${icone.src}`, import.meta.url)).length).toBeGreaterThan(0);
		expect(manifeste.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
		const html = readFileSync(new URL('../../../app.html', import.meta.url), 'utf8');
		expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
		expect(html).toContain('<link rel="apple-touch-icon" href="/icones/apple-touch-icon.png" />');
	});

	it('le renfort polyvalent : une équipe par interrupteur, coché quand ses murs sonnent ; pas pour les autres', () => {
		const page = html({ renfort: [{ id: 2, nom: 'Équipe 2', suivie: true }, { id: 3, nom: 'Équipe 3', suivie: false }] });
		expect(page).toContain('Équipes en renfort');
		expect(page).toMatch(/name="equipe" value="2"[\s\S]*?Équipe 2[\s\S]*?name="equipe" value="3"/);
		expect(page.match(/action="\?\/suivreEquipe"/g)).toHaveLength(2);
		expect(html({})).not.toContain('suivreEquipe');
	});
});
