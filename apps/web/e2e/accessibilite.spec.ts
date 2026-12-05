import AxeBuilder from '@axe-core/playwright';
import type { DonneesFichier, FichierLu } from '@gyro-caserne/socle';
import { expect, test, type Browser, type Locator, type Page, type Request } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ecrireClasseur, lireClasseur } from '../src/lib/fichier-effectif/classeur.ts';
import { connecter } from './connexion.ts';
import { ADRESSE, ETAT_CONNECTE, ETAT_SUPER } from './serveur.ts';

async function sansViolation(page: Page, chemin?: string) {
	if (chemin) await page.goto(chemin);
	// Une fenêtre qui apparaît fausserait le calcul du contraste : on attend la fin de ce qui n'est pas sans fin.
	await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

// Marque unique d'un essai : les projets téléphone et ordinateur peuvent tomber sur la même milliseconde.
function nouvelleMarque(): string {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

for (const theme of ['auto', 'sombre']) {
	test.describe(`thème ${theme}`, () => {
		test.beforeEach(async ({ context }) => {
			await context.addCookies([{ name: 'theme', value: theme, url: ADRESSE }]);
		});

		test.describe('non connecté', () => {
			for (const chemin of ['/connexion', '/affichage', '/donnees']) {
				test(`${chemin} sans violation`, async ({ page }) => {
					await sansViolation(page, chemin);
				});
			}
		});

		test.describe('connecté', () => {
			test.use({ storageState: ETAT_CONNECTE });
			for (const chemin of ['/', '/planning', '/planning?vue=mois', '/planning?vue=annee', '/planning?vue=equipes', '/caserne', '/comites', '/echanges', '/echanges/vie', '/echanges/publier?mur=vie', '/echanges/messages/nouveau', '/echanges/messages/nouveau/groupe', '/notifications', '/moi', '/moi/notifications', '/moi/agenda', '/moi/installer', '/affichage', '/donnees', '/agents', '/profil', '/reservations', '/reservations/1', '/reservations/2', '/reservations/1/reserver', '/reservations/2/reserver', '/reservations/miennes', '/remplacements', '/remplacements/demander', '/remplacements/demander?gardes', '/remplacements/demander?mode=echange', '/remplacements/manoeuvre', '/moi/vacances', '/engins', '/engins/1', '/engins/prise', '/engins/1/prise', '/engins/anomalies', '/engins/anomalies/signaler?engin=1', '/habillement', '/demandes']) {
				test(`${chemin} sans violation`, async ({ page }) => {
					await sansViolation(page, chemin);
				});
			}

			test('aide à l’installation sur iPhone : encart sur l’accueil sans violation ; « Plus tard » l’écarte, le focus va au titre', async ({ browser }) => {
				const iphone = await browser.newContext({ storageState: ETAT_CONNECTE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' });
				await iphone.addCookies([{ name: 'theme', value: theme, url: ADRESSE }]);
				const page = await iphone.newPage();
				await page.goto('/');
				const encart = page.getByRole('region', { name: 'Ajoutez Gyro à votre écran d’accueil' });
				await expect(encart).toBeVisible();
				await sansViolation(page);
				await encart.getByRole('button', { name: 'Plus tard' }).click();
				await expect(encart).toBeHidden();
				await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
				// Après le montage (l'encart n'est jamais rendu côté serveur), il reste écarté.
				await page.reload();
				await page.waitForLoadState('networkidle');
				await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
				await expect(encart).toBeHidden();
				await iphone.close();
			});

			test('bouton « Installer Gyro Caserne » quand le navigateur propose l’installation, sans violation ; il ouvre la fenêtre du navigateur', async ({ page }) => {
				const inviter = (outcome: string) =>
					page.evaluate((issue) => {
						const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => void ((window as unknown as { ouverte: number }).ouverte = 1), userChoice: Promise.resolve({ outcome: issue }) });
						window.dispatchEvent(e);
						return e.defaultPrevented;
					}, outcome);
				await page.goto('/moi/installer');
				await expect(page.getByRole('heading', { name: 'Installer depuis le navigateur' })).toBeVisible();
				// Le bandeau du navigateur est évité : notre bouton le remplace.
				expect(await inviter('dismissed')).toBe(true);
				const bouton = page.getByRole('button', { name: 'Installer Gyro Caserne' });
				await expect(bouton).toBeVisible();
				await sansViolation(page);
				// Refusée : l'invitation a servi, le menu du navigateur reste proposé.
				await bouton.click();
				expect(await page.evaluate(() => (window as unknown as { ouverte?: number }).ouverte)).toBe(1);
				await expect(page.getByRole('heading', { name: 'Installer depuis le navigateur' })).toBeVisible();
				// Acceptée : l'appli est installée.
				await inviter('accepted');
				await bouton.click();
				await expect(page.getByRole('heading', { name: 'L’appli est installée' })).toBeVisible();
			});

			test('prise de garde : le premier geste commence la prise, panneau des participants, sans violation', async ({ page }) => {
				await page.goto('/engins/3/prise');
				await page.waitForLoadState('networkidle');
				const complet = page.getByRole('button', { name: /^(Tout|Le reste) est complet/ });
				if (await complet.count()) {
					await complet.click();
					await expect(page.getByText('Commencée par')).toBeVisible();
					await expect(page.getByRole('button', { name: /^Annuler/ })).toBeVisible();
				}
				await sansViolation(page);
				await page.getByRole('link', { name: /Participants :/ }).click();
				const panneau = page.getByRole('dialog', { name: 'Participants' });
				await expect(panneau).toBeVisible();
				await panneau.getByLabel('Chercher un agent').fill('a');
				await sansViolation(page);
				await panneau.getByRole('button', { name: 'Enregistrer les participants' }).click();
				await expect(panneau).toBeHidden();
			});

			test('signaler un problème puis son suivi, gestes ouverts, sans violation', async ({ page }) => {
				await page.goto('/engins/anomalies/signaler?engin=1');
				await page.waitForLoadState('networkidle');
				await page.getByLabel('Le problème').fill(`Phare avant ${nouvelleMarque()}`);
				await page.getByRole('button', { name: 'Signaler' }).click();
				await expect(page).toHaveURL(/\/engins\/anomalies\/\d+\?signalee$/);
				await expect(page.getByRole('heading', { level: 2, name: 'Suivi' })).toBeVisible();
				await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
				await sansViolation(page);
			});

			test('demander une tenue (Habillement mène à « Faire une demande », le référent choisi) puis son suivi, sans violation', async ({ page }) => {
				await page.goto('/habillement');
				await expect(page).toHaveURL(/\/demandes\?role=\d+$/);
				await page.waitForLoadState('networkidle');
				await expect(page.getByRole('radio', { name: 'Référent habillement', exact: true })).toBeChecked();
				await page.getByLabel('Votre demande').fill(`Veste textile en L ${nouvelleMarque()}`);
				await page.getByRole('button', { name: 'Envoyer la demande' }).click();
				await expect(page).toHaveURL(/\/demandes\/\d+\?envoyee$/);
				await expect(page.getByRole('heading', { level: 2, name: 'Suivi' })).toBeVisible();
				await sansViolation(page);
				await page.getByLabel('Ajouter une précision').fill('Plutôt longue');
				await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
				await expect(page.getByText('Plutôt longue')).toBeVisible();
				await sansViolation(page);
			});

			test('habillement, super administrateur : toutes les demandes du rôle et une demande, sans violation', async ({ browser }) => {
				const gestion = await pageSuper(browser, theme);
				await gestion.goto('/habillement');
				await expect(gestion).toHaveURL(/\/demandes\?role=\d+$/);
				const role = new URL(gestion.url()).searchParams.get('role');
				await sansViolation(gestion, `/demandes/role/${role}`);
				await gestion.getByRole('link', { name: /Veste textile en L, la mienne est déchirée/ }).first().click();
				await expect(gestion.getByRole('heading', { level: 2, name: 'Le fil' })).toBeVisible();
				await sansViolation(gestion);
				await gestion.context().close();
			});

			test('publier, sondage ouvert, sans violation', async ({ page }) => {
				await page.goto('/echanges/publier?mur=vie');
				await formulairePret(page);
				await page.locator('summary', { hasText: 'Sondage' }).click();
				await expect(page.getByLabel('Ferme le')).toBeVisible();
				await sansViolation(page);
			});

			test('échanges remplis : accueil, notifications, mur et publication sans violation', async ({ browser, page }) => {
				const gestion = await pageSuper(browser, theme);
				const marque = nouvelleMarque();
				await gestion.goto('/echanges/centre');
				const annonce = await publier(gestion, { type: 'Annonce', texte: `Consigne ${marque}`, prise: true });
				// Événement lointain avec sondage : la clôture préremplie s'arrête un an après l'ouverture.
				await publier(gestion, { type: 'Événement', texte: `Manœuvre ${marque}`, debut: '2099-06-01T18:30', lieu: 'Caserne', question: 'Petit déjeuner ?', reponses: ['Oui', 'Non'] });
				// L'auteur voit le suivi de son annonce.
				await gestion.goto(`/echanges/centre/${annonce}`);
				await expect(gestion.getByRole('heading', { level: 2, name: 'Suivi' })).toBeVisible();
				await toutOuvrir(gestion);
				await sansViolation(gestion);
				await gestion.context().close();

				await page.goto('/');
				await expect(page.getByRole('heading', { name: 'À ne pas manquer' })).toBeVisible();
				await expect(page.getByRole('button', { name: `Pris connaissance : Consigne ${marque}` })).toBeVisible();
				await expect(page.getByRole('group', { name: `Votre réponse : Manœuvre ${marque}` })).toBeVisible();
				await sansViolation(page);
				await page.goto('/notifications');
				await expect(page.getByRole('link', { name: new RegExp(`Consigne ${marque}`) })).toBeVisible();
				await sansViolation(page);
				for (const chemin of ['/echanges/centre', `/echanges/centre/${annonce}`]) {
					await page.goto(chemin);
					await toutOuvrir(page);
					await sansViolation(page);
				}
			});
		});

		// Le super administrateur voit tous les murs : un de chaque sorte, remplis, au niveau Vivant.
		for (const mouvement of ['no-preference', 'reduce'] as const) {
			test.describe(`échanges, niveau vivant, mouvement ${mouvement}`, () => {
				test.use({ storageState: ETAT_SUPER, reducedMotion: mouvement });

				test('la liste, un mur de chaque sorte et Publier sans violation', async ({ page, context }) => {
					await context.addCookies([{ name: 'niveau', value: 'vivant', url: ADRESSE }]);
					const marque = nouvelleMarque();
					await page.goto('/echanges');
					const lien = async (debut: string) => (await page.locator(`a[href^="/echanges/${debut}"]`).first().getAttribute('href'))!;
					const murs = ['/echanges/centre', '/echanges/vie', await lien('equipe:'), await lien('comite:')];
					await page.goto('/echanges/vie');
					await publier(page, { texte: `Sortie ${marque}`, question: 'Quel jour ?', reponses: ['Samedi', 'Dimanche'] });
					for (const mur of murs.slice(2)) {
						await page.goto(mur);
						await publier(page, { texte: `Nouvelle ${marque}` });
					}
					for (const chemin of ['/echanges', ...murs, '/echanges/publier']) {
						await page.goto(chemin);
						await toutOuvrir(page);
						await sansViolation(page);
						if (mouvement === 'reduce') expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
					}
				});
			});
		}

		test.describe('écrans en pleine place', () => {
			test.use({ storageState: ETAT_CONNECTE });

			test('une conversation : au téléphone, ni en-tête ni onglets, le retour et le nom restent ; une seule cloche partout', async ({ page }) => {
				const telephone = page.viewportSize()!.width < 1024;
				const groupe = await groupeAvecMessages(page, `Groupe ${nouvelleMarque()}`);
				await page.goto(groupe);
				await page.waitForLoadState('networkidle');
				const onglets = page.getByRole('navigation', { name: 'Navigation principale' });
				const cloche = page.getByRole('link', { name: /^Notifications/ });
				const retour = page.getByRole('link', { name: 'Retour aux messages' });
				await expect(retour).toBeVisible();
				await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
				await expect(page.getByRole('button', { name: /^Couper les notifications/ })).toBeVisible();
				await expect(onglets).toBeVisible({ visible: !telephone });
				await expect(cloche).toBeVisible({ visible: !telephone });
				// La saisie est tout en bas de l'écran, sans barre dessous au téléphone.
				const saisie = (await page.getByRole('textbox', { name: 'Votre message' }).boundingBox())!;
				expect(saisie.y + saisie.height).toBeLessThanOrEqual(page.viewportSize()!.height);
				if (telephone) expect(page.viewportSize()!.height - (saisie.y + saisie.height)).toBeLessThan(40);
				// « Aller au contenu » reste le premier arrêt du clavier.
				await page.keyboard.press('Tab');
				await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
				await page.keyboard.press('Enter');
				await expect(page.locator('main')).toBeFocused();
				// La conversation qui va naître, écrite à une personne : pareil.
				await page.goto('/echanges/messages/nouveau');
				await page.locator('h2:text-is("Tout le centre") ~ ul a').first().click();
				await page.waitForURL(/\/echanges\/messages\/(a\/)?\d+/);
				await expect(page.getByRole('textbox', { name: 'Votre message' })).toBeVisible();
				await expect(onglets).toBeVisible({ visible: !telephone });
				await page.goto(groupe);
				// Les infos, puis le retour : chaque page retrouve sa navigation.
				await page.locator('a.qui').click();
				await expect(page).toHaveURL(/\/infos$/);
				await expect(onglets).toBeVisible();
				for (const chemin of ['/echanges/messages', '/echanges/messages/nouveau', '/echanges/vie', '/echanges/messages/999999']) {
					await page.goto(chemin);
					await expect(onglets, chemin).toBeVisible();
				}
			});

			test('Agents : à l’ordinateur une colonne par équipe, au téléphone des équipes repliées', async ({ page }) => {
				await page.goto('/agents');
				await page.waitForLoadState('networkidle');
				const equipe = (n: number) => page.getByRole('button', { name: new RegExp(`^Équipe ${n}`) });
				if (page.viewportSize()!.width >= 1024) {
					const [a, b] = [(await equipe(1).boundingBox())!, (await equipe(2).boundingBox())!];
					expect(b.y).toBe(a.y);
					expect(b.x).toBeGreaterThan(a.x);
					await expect(page.locator('li.agent').first()).toBeVisible();
				} else {
					await expect(equipe(1)).toHaveAttribute('aria-expanded', 'false');
					await expect(page.locator('li.agent').first()).toBeHidden();
					await equipe(1).focus();
					await page.keyboard.press('Enter');
					await expect(page.locator('li.agent').first()).toBeVisible();
				}
			});

			test('la photo se choisit au clavier : le focus se voit, le nom du fichier s’affiche, on peut la retirer', async ({ page }) => {
				await page.goto('/engins/anomalies/signaler?engin=1');
				await page.waitForLoadState('networkidle');
				const champ = page.getByLabel('Photo');
				// Au clavier : depuis la note, Tab arrive sur la photo.
				await page.getByLabel(/^Note/).focus();
				await page.keyboard.press('Tab');
				await expect(champ).toBeFocused();
				await expect(page.locator('span.zone')).toHaveCSS('outline-style', 'solid');
				await champ.setInputFiles({ name: 'phare.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
				await expect(page.locator('span.zone')).toContainText('phare.jpg');
				expect((await page.locator('span.zone').boundingBox())!.height).toBeGreaterThanOrEqual(44);
				await page.getByRole('button', { name: /^Retirer/ }).click();
				await expect(page.locator('span.zone')).toContainText('Ajouter une photo');
				await expect(champ).toBeFocused();
				expect(await champ.inputValue()).toBe('');
			});
		});

		// La messagerie, remplie : la liste, nouveau message, un groupe et ses infos, une conversation à deux, au niveau Vivant.
		for (const mouvement of ['no-preference', 'reduce'] as const) {
			test.describe(`messagerie, niveau vivant, mouvement ${mouvement}`, () => {
				test.use({ storageState: ETAT_CONNECTE, reducedMotion: mouvement });

				test('la liste, nouveau message, une conversation et ses infos sans violation, sans débord', async ({ page, context }) => {
					await context.addCookies([{ name: 'niveau', value: 'vivant', url: ADRESSE }]);
					const groupe = await groupeAvecMessages(page, `Groupe ${nouvelleMarque()}`);
					await page.goto('/echanges/messages/nouveau');
					await page.locator('h2:text-is("Tout le centre") ~ ul a').first().click();
					await page.waitForURL(/\/echanges\/messages\/(a\/)?\d+/);
					const aDeux = new URL(page.url()).pathname;
					for (const chemin of ['/echanges/messages', '/echanges/messages/nouveau', '/echanges/messages/nouveau/groupe', groupe, `${groupe}/infos`, aDeux]) {
						await page.goto(chemin);
						await page.waitForLoadState('networkidle');
						await sansViolation(page);
						expect(await page.evaluate(() => document.documentElement.scrollWidth), chemin).toBeLessThanOrEqual(page.viewportSize()!.width);
						if (mouvement === 'reduce') expect(await page.evaluate(() => document.getAnimations().length), chemin).toBe(0);
					}
				});
			});
		}

		test.describe('super administrateur', () => {
			test.use({ storageState: ETAT_SUPER });
			for (const chemin of ['/caserne', '/comites', '/moi', '/agents', '/agents/nouveau', '/profil', '/reglages', '/echanges/centre', '/echanges/publier', '/reservations', '/reservations/a-valider', '/reservations/materiel', '/planning', '/planning/preparer', '/planning/preparer?etape=fetes', '/planning/preparer?etape=manoeuvres&manoeuvre=nouvelle', '/planning/preparer?etape=reperes', '/planning/preparer?etape=publier', '/planning/preparer/manoeuvre', `/planning/preparer?annee=${new Date().getFullYear() + 3}&proposition=1`, '/reglages/aptitudes', '/remplacements', '/planning/preparer/fichier', '/planning/ete', '/reglages/armement', '/engins', '/engins/nouveau', '/engins/1/modifier', '/engins/fiches', '/engins/fiches/1', '/engins/fiches/fichier']) {
				test(`${chemin} sans violation`, async ({ page }) => {
					await sansViolation(page, chemin);
				});
			}

			test('engin et éditeur de fiche, zones et formulaires ouverts, sans violation', async ({ page }) => {
				// Le bouton d'une zone ne répond qu'une fois la page prête : on réessaie.
				const ouvrirCabine = async () => {
					const bouton = page.getByRole('button', { name: /^Cabine/ });
					await expect(async () => {
						if ((await bouton.getAttribute('aria-expanded')) === 'false') await bouton.click();
						await expect(bouton).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
					}).toPass();
				};
				await page.goto('/engins/1');
				await ouvrirCabine();
				await sansViolation(page);
				await page.goto('/engins/fiches/1?retirer-zone=1');
				await ouvrirCabine();
				await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
				await sansViolation(page);
			});

			test('fiche d’un agent, blocs ouverts, sans violation, erreur de départ comprise', async ({ page }) => {
				test.setTimeout(60_000);
				await page.goto(await ficheDe(page, 'Alice Martin'));
				await page.waitForLoadState('networkidle');
				await toutOuvrir(page);
				await sansViolation(page);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
				// Sans « Je confirme », rien n'est effacé : le bloc se rouvre seul avec l'erreur.
				await page.getByRole('button', { name: 'Déclarer le départ' }).click();
				await expect(page.getByText('Cochez « Je confirme » pour déclarer le départ.')).toBeVisible();
				await sansViolation(page);
			});

			test('responsabilités en cours, à venir et passées : Qui fait quoi et la fiche sans violation', async ({ page }) => {
				const agent = await nouvelAgent(page);
				await nommer(page, agent.fiche, 'Référent pharmacie');
				await nommer(page, agent.fiche, 'Référent engins', { debut: '2099-01-01' });
				await nommer(page, agent.fiche, 'Chef de garde', { debut: '2020-01-01', fin: '2020-12-31' });
				await sansViolation(page, '/comites');

				await page.goto(agent.fiche);
				const cartes = await blocDeFiche(page, 'Rôles', (b) => b.locator('summary', { hasText: 'Passées (1)' }));
				await cartes.locator('summary', { hasText: 'Passées (1)' }).click();
				await expect(cartes.getByText('Chef de garde (Équipe 1)', { exact: true })).toBeVisible();
				// Terminer sans « Je confirme » : l'erreur reliée à sa case.
				await cartes.locator('li', { hasText: 'Référent pharmacie' }).getByRole('button', { name: 'Terminer' }).click();
				await expect(cartes.locator('li', { hasText: 'Référent pharmacie' }).getByRole('alert')).toHaveText('Cochez « Je confirme » pour terminer ce rôle.');
				await sansViolation(page);
			});

			test('/agents/fichier sans violation, avant et après le dépôt d’un fichier', async ({ page }) => {
				await ouvrirFichier(page);
				await sansViolation(page);
				const modele = (await (await page.request.get('/agents/fichier/donnees?modele=1')).json()) as DonneesFichier;
				const marque = nouvelleMarque();
				await deposer(page, await classeur(modele.entetes, [arrivee(modele.entetes, marque, 'Yanis')], null));
				await expect(page.getByRole('heading', { level: 3, name: '1 arrivée' })).toBeVisible();
				await sansViolation(page);
			});

			test('/agents filtrée et cherchée, sans violation', async ({ page }) => {
				for (const chemin of ['/agents?filtre=a-completer', '/agents?filtre=indisponibles', '/agents?filtre=partis', '/agents?texte=Martin&filtre=partis']) await sansViolation(page, chemin);
			});

			test('Qui fait quoi : volet « Nommer » et volet d’une personne ouverts, sans violation', async ({ page }) => {
				const agent = await nouvelAgent(page);
				await nommer(page, agent.fiche, 'Référent technique');
				await page.goto('/comites');
				await page.waitForLoadState('networkidle');
				await ouvrirGroupe(page, 'Autres rôles');
				await page.getByRole('link', { name: 'Ajouter (Référent pharmacie)', exact: true }).click();
				await expect(page.getByRole('dialog', { name: 'Nommer', exact: true })).toBeVisible();
				await sansViolation(page);
				await page.keyboard.press('Escape');
				await expect(page.getByRole('dialog')).toHaveCount(0);
				// Le référent technique n'est pas toujours tenu : sa carte est dans « Autres rôles », déjà ouvert. Au-delà de cinq titulaires
				// (les e2e en nomment beaucoup), les autres sont sous « Voir les N titulaires » : tout est déplié.
				await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
				await page.getByRole('link', { name: new RegExp(`^${agent.nom}`) }).click();
				await expect(page.getByRole('dialog', { name: agent.nom, exact: true })).toBeVisible();
				await sansViolation(page);
			});

			test('réglages, groupes et blocs ouverts : sans violation, sans débord', async ({ page }) => {
				for (const chemin of ['/reglages', `/reglages/roles/${await idRole(page, 'Référent engins')}`, '/reglages/roles/nouveau?modele=vierge', '/reglages/comites/nouveau']) {
					await page.goto(chemin);
					await page.waitForLoadState('networkidle');
					await toutOuvrir(page);
					await sansViolation(page);
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
				}
			});

			test('réglages : choix du modèle, rôle système en lecture seule, profil : sans violation, sans débord', async ({ page }) => {
				const systeme = await idReglage(page, 'roles', 'Chef de centre');
				const profil = await idReglage(page, 'profils', 'Agent');
				for (const chemin of ['/reglages/roles/nouveau', `/reglages/roles/${systeme}`, `/reglages/profils/${profil}`]) {
					await page.goto(chemin);
					await page.waitForLoadState('networkidle');
					await toutOuvrir(page);
					await sansViolation(page);
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
				}
			});
		});
	});
}

// Un groupe avec les deux premières personnes de l'annuaire, et deux messages (dont une réponse) : son adresse.
async function groupeAvecMessages(page: Page, nom: string): Promise<string> {
	await page.goto('/echanges/messages/nouveau/groupe');
	await page.waitForLoadState('networkidle');
	await page.locator('label.ligne').nth(0).click();
	await page.locator('label.ligne').nth(1).click();
	await page.getByRole('button', { name: 'Suivant' }).click();
	await page.getByLabel('Nom du groupe').fill(nom);
	await page.getByRole('button', { name: 'Créer' }).click();
	await page.waitForURL(/\/echanges\/messages\/\d+$/);
	await page.waitForLoadState('networkidle');
	for (const texte of ['Qui vient samedi ?', 'Moi, avec le gâteau.']) {
		await page.getByRole('textbox', { name: 'Votre message' }).fill(texte);
		await page.getByRole('button', { name: 'Envoyer' }).click();
		await expect(page.getByRole('log').getByText(texte, { exact: true })).toBeVisible();
	}
	return new URL(page.url()).pathname;
}

// Ouvre les groupes repliés et les blocs <details> de la page.
async function toutOuvrir(page: Page) {
	// Des poignées fixes : `all()` renverrait des « n-ième bouton fermé », qui glissent à chaque ouverture.
	for (const bouton of await page.locator('button[aria-expanded="false"]').elementHandles()) if (await bouton.isVisible()) await bouton.click();
	await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
}

// L'identifiant d'un rôle, lu dans le lien de la liste des réglages.
async function idRole(page: Page, nom: string): Promise<string> {
	await page.goto('/reglages');
	const href = await page.locator('main a', { hasText: nom }).first().getAttribute('href');
	return href!.split('/').pop()!;
}

// La zone lue de la barre du bas (les autres zones « status » de la page sont des div).
const barreDe = (page: Page) => page.locator('p[role="status"]');

// Même chose au nom exact, pour un rôle (`roles`) ou un profil (`profils`).
async function idReglage(page: Page, type: 'roles' | 'profils', nom: string): Promise<string> {
	await page.goto('/reglages');
	const lien = page.locator(`main a[href^="/reglages/${type}/"]`).filter({ has: page.getByText(nom, { exact: true }) });
	return (await lien.getAttribute('href'))!.split('/').pop()!;
}

// Le groupe d'un domaine, ouvert. Sur ordinateur, les domaines s'ouvrent seuls une fois la page prête :
// on n'ouvre que si besoin, et on réessaie tant que la page n'est pas prête. Au retour, la page est prête.
async function domaineOuvert(page: Page, nom: string) {
	const bouton = page.getByRole('button', { name: new RegExp(`^${nom}`) });
	const groupe = page.locator('main section').filter({ has: bouton });
	const premier = groupe.getByRole('radio').first();
	await expect(async () => {
		if (!(await premier.isVisible())) await bouton.click();
		await expect(premier).toBeVisible({ timeout: 1000 });
	}).toPass();
	return { bouton, groupe };
}

// Au téléphone, les équipes sont repliées : on ouvre celle demandée (une fois la page prête, sinon elle se replierait après coup).
async function ouvrirEquipe(page: Page, titre = 'Équipe 1') {
	await page.waitForLoadState('networkidle');
	const bouton = page.getByRole('button', { name: new RegExp(`^${titre}`) });
	if ((await bouton.getAttribute('aria-expanded')) === 'false') await bouton.click();
}

// Adresse de la fiche, lue dans la liste de gestion.
async function ficheDe(page: Page, nom: string): Promise<string> {
	await page.goto(`/agents?texte=${encodeURIComponent(nom.split(' ')[1]!)}`);
	return (await page.getByRole('link', { name: nom, exact: true }).getAttribute('href'))!;
}

// Un agent neuf (de l'équipe 1 par défaut), pour des tests qui ne dépendent pas les uns des autres. On finit sur sa fiche.
async function nouvelAgent(page: Page, equipe = 'Équipe 1'): Promise<{ nom: string; fiche: string; email: string }> {
	const marque = nouvelleMarque();
	const nom = `Essai${marque}`;
	await page.goto('/agents/nouveau');
	await page.getByLabel('Prénom').fill('Zoé');
	await page.getByLabel('Nom', { exact: true }).fill(nom);
	const email = `zoe.${marque}@exemple.fr`;
	await page.getByLabel('E-mail').fill(email);
	// Les filtres de la liste sont aussi dans la page : chaque libellé doit viser le champ de l'ajout.
	await page.locator('form[method="POST"]').getByRole('combobox', { name: 'Équipe' }).selectOption({ label: equipe });
	await page.getByRole('button', { name: "Ajouter l'agent" }).click();
	await expect(page).toHaveURL(/\/agents\/\d+$/);
	await expect(page.getByRole('heading', { level: 1, name: `Zoé ${nom}` })).toBeVisible();
	await expect(page.locator('form[action^="?/equipe"]').getByLabel('Équipe').locator('option:checked')).toHaveText(equipe);
	return { nom: `Zoé ${nom}`, fiche: new URL(page.url()).pathname, email };
}

// Sur la fiche d'un agent, « Nommer à un rôle » (équipe 1 ou comité « Amicale » si le rôle en vise un).
async function nommer(page: Page, fiche: string, role: string, dates: { debut?: string; fin?: string } = {}) {
	await page.goto(fiche);
	const bloc = await blocDeFiche(page, 'Rôles', (b) => b.locator('summary', { hasText: 'Nommer à un rôle' }));
	const repli = bloc.locator('details', { has: page.locator('summary', { hasText: 'Nommer à un rôle' }) });
	if ((await repli.getAttribute('open')) === null) await repli.locator('summary').click();
	const formulaire = repli.locator('form[action^="?/attribuer"]');
	await formulaire.getByLabel('Rôle', { exact: true }).selectOption({ label: role });
	const equipe = formulaire.getByRole('combobox', { name: 'Équipe' });
	if ((await equipe.count()) > 0) await equipe.selectOption({ label: 'Équipe 1' });
	const comite = formulaire.getByRole('combobox', { name: 'Comité' });
	if ((await comite.count()) > 0) await comite.selectOption({ label: 'Amicale' });
	if (dates.debut) await formulaire.getByLabel('À partir du', { exact: true }).fill(dates.debut);
	if (dates.fin) await formulaire.getByLabel('Dernier jour', { exact: true }).fill(dates.fin);
	await formulaire.getByRole('button', { name: 'Nommer', exact: true }).click();
	await expect(formulaire.getByRole('status')).toHaveText('Nomination enregistrée.');
}

// Sur Qui fait quoi, déplier un groupe par son titre.
async function ouvrirGroupe(page: Page, titre: string) {
	// Le titre est dans le résumé du dépliage : on le vise par sa balise.
	const groupe = page.locator('details.groupe', { has: page.locator('summary h2', { hasText: new RegExp(`^${titre}$`) }) });
	if ((await groupe.getAttribute('open')) === null) await groupe.locator(':scope > summary').click();
	return groupe;
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// La page du fichier, prête : avant l'hydratation, boutons et champ fichier ne font rien.
async function ouvrirFichier(page: Page) {
	await page.goto('/agents/fichier');
	await page.waitForLoadState('networkidle');
}

// Cliquer sur le bouton, attendre le vrai téléchargement et relire le classeur reçu.
async function telecharger(page: Page, bouton: string): Promise<{ nom: string; lu: FichierLu }> {
	const [telechargement] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: bouton }).click()]);
	const lu = await lireClasseur(new Blob([readFileSync((await telechargement.path())!)]));
	return { nom: telechargement.suggestedFilename(), lu };
}

// Classeur fictif écrit comme l'appli l'écrit (listes déroulantes inutiles ici).
async function classeur(entetes: string[], lignes: string[][], repere: FichierLu['repere']): Promise<Buffer> {
	const listes = { grades: [], equipes: [], statuts: [], profils: [], rolesComite: [] };
	return Buffer.from(await (await ecrireClasseur({ entetes, listes, colonnesListe: {}, lignes, repere })).arrayBuffer());
}

// Ligne d'arrivée (sans n°) d'un agent fictif de l'équipe 1, dans l'ordre des en-têtes.
function arrivee(entetes: string[], marque: string, prenom: string): string[] {
	const valeurs: Record<string, string> = { 'E-mail': `${prenom.toLowerCase()}.${marque}@exemple.fr`, Prénom: prenom, Nom: `Import${marque}`, Équipe: 'Équipe 1', Profil: 'Agent' };
	return entetes.map((e) => valeurs[e] ?? '');
}

async function deposer(page: Page, contenu: Buffer) {
	await page.getByLabel('Importer un fichier').setInputFiles({ name: 'effectif.xlsx', mimeType: XLSX, buffer: contenu });
	await expect(page.getByRole('heading', { level: 2, name: "Aperçu de l'import" })).toBeVisible();
}

// Ouvre un bloc de la fiche et renvoie sa section. Le bouton ne répond qu'une fois la page prête : on réessaie.
async function blocDeFiche(page: Page, titre: string, attendu: (bloc: Locator) => Locator): Promise<Locator> {
	const bouton = page.getByRole('button', { name: new RegExp(`^${titre}`) });
	const bloc = page.locator('section').filter({ has: bouton });
	await expect(async () => {
		if ((await bouton.getAttribute('aria-expanded')) === 'false') await bouton.click();
		await expect(attendu(bloc)).toBeVisible({ timeout: 1000 });
	}).toPass();
	return bloc;
}

// À 390 px : un titre sur plusieurs lignes ne mord plus sur sa sous-ligne, et les trois réponses tiennent sur une ligne.
test.describe('accueil au téléphone', () => {
	test.use({ storageState: ETAT_CONNECTE });

	test('titre long : la ligne entière en cible, sans recouvrement ; réponses sur une ligne', async ({ browser, page }, info) => {
		test.skip(info.project.name !== 'telephone', 'mesure à 390 px');
		const gestion = await pageSuper(browser);
		const marque = nouvelleMarque();
		await gestion.goto('/echanges/centre');
		await publier(gestion, { type: 'Événement', texte: `Manœuvre ${marque} : désincarcération sur la plateforme du centre`, debut: '2099-06-02T18:30', lieu: 'Caserne' });
		await gestion.context().close();

		await page.goto('/');
		const rangee = page.locator('li').filter({ hasText: marque });
		const titre = rangee.locator('a.titre');
		const texte = await titre.evaluate((a) => {
			const plage = document.createRange();
			plage.selectNodeContents(a);
			const lignes = [...plage.getClientRects()];
			return { lignes: new Set(lignes.map((l) => Math.round(l.top))).size, bas: Math.max(...lignes.map((l) => l.bottom)) };
		});
		expect(texte.lignes).toBeGreaterThan(1);
		expect(texte.bas).toBeLessThanOrEqual((await rangee.locator('.sous').boundingBox())!.y);
		// La cible est la ligne entière : le lien du titre s'étend à toute la ligne.
		expect(await titre.evaluate((a) => getComputedStyle(a, '::after').position)).toBe('absolute');
		expect((await rangee.locator('.rangee').boundingBox())!.height).toBeGreaterThanOrEqual(44);

		const unSeulRang = async () => {
			const hauts = await rangee.getByRole('group').getByRole('button').evaluateAll((boutons) => boutons.map((b) => b.getBoundingClientRect().top));
			expect(hauts).toHaveLength(3);
			expect(new Set(hauts).size).toBe(1);
		};
		await unSeulRang();
		// Choisie, la réponse prend une coche et s'élargit.
		await rangee.getByRole('button', { name: 'Incertain' }).click();
		await expect(rangee.getByRole('button', { name: 'Incertain' })).toHaveAttribute('aria-pressed', 'true');
		await unSeulRang();
		// Toute la ligne mène à la publication : un appui sur la date, hors du titre, l'ouvre.
		await rangee.locator('.rangee').click({ position: { x: 30, y: 30 } });
		await expect(page).toHaveURL(/\/echanges\/[^/]+\/\d+/);
	});
});

// Une page du super administrateur, dans le thème voulu.
async function pageSuper(browser: Browser, theme?: string): Promise<Page> {
	const contexte = await browser.newContext({ storageState: ETAT_SUPER });
	if (theme) await contexte.addCookies([{ name: 'theme', value: theme, url: ADRESSE }]);
	return contexte.newPage();
}

// Une page où l'agent vient de se connecter.
async function pageAgent(browser: Browser, email: string): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await connecter(page, email);
	return page;
}

// La page Publier, une fois prête : avec JavaScript, les champs d'événement se cachent.
async function formulairePret(page: Page): Promise<Locator> {
	const formulaire = page.locator('form[action="?/publier"]');
	await expect(formulaire.getByRole('group', { name: 'Pour un événement' })).toBeHidden();
	return formulaire;
}

type Saisie = { type?: string; texte: string; prise?: boolean; debut?: string; lieu?: string; equipes?: string[]; question?: string; reponses?: string[]; photo?: Buffer };

// Publie depuis le mur ouvert (lien « Publier dans … ») ; de retour sur le mur, renvoie l'identifiant de la publication, lu dans l'adresse.
async function publier(page: Page, s: Saisie): Promise<number> {
	await page.getByRole('link', { name: /^Publier dans / }).click();
	const formulaire = await formulairePret(page);
	if (s.type) await formulaire.getByRole('radio', { name: new RegExp(`^${s.type}`) }).check();
	await formulaire.getByLabel('Votre message', { exact: true }).fill(s.texte);
	if (s.prise) await formulaire.getByLabel('Demander une prise de connaissance (annonce)').check();
	if (s.debut) await formulaire.getByLabel('Date et heure').fill(s.debut);
	if (s.lieu) await formulaire.getByLabel('Lieu', { exact: true }).fill(s.lieu);
	for (const equipe of s.equipes ?? []) await formulaire.getByRole('checkbox', { name: equipe, exact: true }).check();
	if (s.question) {
		await formulaire.locator('summary', { hasText: 'Sondage' }).click();
		await formulaire.getByLabel('Question', { exact: true }).fill(s.question);
		for (const [i, r] of (s.reponses ?? []).entries()) {
			const champ = formulaire.getByLabel(`Réponse ${i + 1}`, { exact: true });
			if (!(await champ.isVisible())) await formulaire.getByRole('button', { name: '+ Ajouter une réponse' }).click();
			await champ.fill(r);
		}
	}
	if (s.photo) await formulaire.getByLabel('Photos').setInputFiles({ name: 'essai.jpg', mimeType: 'image/jpeg', buffer: s.photo });
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/[^/]+#publication-\d+$/);
	await expect(publicationDe(page, s.texte)).toBeVisible();
	return Number(new URL(page.url()).hash.split('-').pop());
}

const publicationDe = (page: Page, texte: string) => page.locator('article').filter({ hasText: texte });

// Une petite photo fictive en JPEG, dessinée par le navigateur.
async function photoFictive(page: Page): Promise<Buffer> {
	const adresse = await page.evaluate(() => {
		const toile = document.createElement('canvas');
		toile.width = 160;
		toile.height = 120;
		const dessin = toile.getContext('2d')!;
		dessin.fillStyle = '#b22222';
		dessin.fillRect(0, 0, 160, 120);
		dessin.fillStyle = '#ffffff';
		dessin.fillRect(40, 30, 80, 60);
		return toile.toDataURL('image/jpeg', 0.8);
	});
	return Buffer.from(adresse.split(',')[1]!, 'base64');
}

test.describe('échanges', () => {
	test('annonce à prendre en compte : l’agent la voit sur son accueil, « Pris connaissance » la retire, l’auteur voit qui l’a fait', async ({ browser }) => {
		const gestion = await pageSuper(browser);
		const titre = `Consigne ${nouvelleMarque()}`;
		await gestion.goto('/echanges/centre');
		const id = await publier(gestion, { type: 'Annonce', texte: titre, prise: true });

		const agent = await (await browser.newContext({ storageState: ETAT_CONNECTE })).newPage();
		await agent.goto('/');
		// Page prête : le geste passe par JavaScript, qui garde le focus dans la section.
		await expect(agent.locator('.accueil[data-pret]')).toBeAttached();
		const bouton = agent.getByRole('button', { name: `Pris connaissance : ${titre}` });
		await bouton.click();
		await expect(bouton).toHaveCount(0);
		await expect(agent.locator(':focus')).toHaveAttribute('id', /^(a-ne-pas-manquer|contenu)$/);
		await expect(agent.getByRole('link', { name: titre, exact: true })).toHaveCount(0);
		await agent.context().close();

		await gestion.goto(`/echanges/centre/${id}`);
		const suivi = gestion.locator('#suivi');
		await expect(suivi).toContainText('1 a pris connaissance');
		await expect(suivi).toContainText('pas encore');
		await suivi.locator('summary', { hasText: 'Qui n’a pas encore pris connaissance' }).click();
		await expect(suivi.getByText('Alice Martin', { exact: true })).toBeVisible();
		await suivi.locator('summary', { hasText: 'Qui a pris connaissance' }).click();
		await expect(suivi.getByText('Test Fictif', { exact: true })).toBeVisible();
		await gestion.context().close();
	});

	test('habillement, référente fictive : sa casquette, puis une demande et le panneau « Faire avancer », sans violation', async ({ browser }) => {
		const page = await pageAgent(browser, 'chloe.durand@exemple.fr');
		await sansViolation(page, '/');
		await expect(page.getByRole('heading', { name: 'Raccourcis' })).toBeVisible();
		await page.getByRole('link', { name: 'Toutes les demandes', exact: true }).click();
		await expect(page).toHaveURL(/\/demandes\/role\/\d+$/);
		await page.getByRole('link', { name: /Rangers, taille 43/ }).filter({ hasText: 'Bruno Petit' }).click();
		await expect(page).toHaveURL(/\/demandes\/\d+$/);
		await page.goto(`${page.url()}?panneau=avancer`);
		const avancer = page.getByRole('dialog', { name: 'Faire avancer' });
		await expect(avancer.getByRole('radio', { name: 'En stock', exact: true })).toBeVisible();
		await expect(avancer.getByRole('radio', { name: 'Commandée au SDIS', exact: true })).toBeVisible();
		await sansViolation(page);
		await page.context().close();
	});

	test('événement convoquant l’équipe 1 : un agent de l’équipe 1 répond depuis l’accueil, un agent de l’équipe 2 ne le voit pas', async ({ browser }) => {
		const gestion = await pageSuper(browser);
		const un = await nouvelAgent(gestion);
		const deux = await nouvelAgent(gestion, 'Équipe 2');
		const titre = `Manœuvre ${nouvelleMarque()}`;
		await gestion.goto('/echanges/centre');
		await publier(gestion, { type: 'Événement', texte: titre, debut: '2099-06-01T18:30', lieu: 'Caserne', equipes: ['Équipe 1'] });
		await gestion.context().close();

		const agentUn = await pageAgent(browser, un.email);
		const reponse = agentUn.getByRole('group', { name: `Votre réponse : ${titre}` });
		await expect(agentUn.locator('.accueil[data-pret]')).toBeAttached();
		await reponse.getByRole('button', { name: 'Présent' }).click();
		await expect(reponse.getByRole('button', { name: 'Présent' })).toHaveAttribute('aria-pressed', 'true');
		await expect(reponse.getByRole('button', { name: 'Présent' })).toBeFocused();
		await agentUn.reload();
		await expect(reponse.getByRole('button', { name: 'Présent' })).toHaveAttribute('aria-pressed', 'true');
		await expect(reponse.getByRole('button', { name: 'Absent' })).toHaveAttribute('aria-pressed', 'false');
		await agentUn.context().close();

		const agentDeux = await pageAgent(browser, deux.email);
		// Accueil prêt avant de constater l'absence.
		await expect(agentDeux.locator('.accueil[data-pret]')).toBeAttached();
		await expect(agentDeux.getByText(titre)).toHaveCount(0);
		// Sur le mur, il lit l'événement sans être convoqué : pas de réponse à donner.
		await agentDeux.goto('/echanges/centre');
		await expect(publicationDe(agentDeux, titre)).toContainText('Équipe 1');
		await expect(publicationDe(agentDeux, titre).getByRole('group', { name: 'Votre réponse' })).toHaveCount(0);
		await agentDeux.context().close();
	});

	test('une photo publiée sur le mur de l’équipe 1 s’affiche ; un agent de l’équipe 2 ne peut pas l’ouvrir : 403', async ({ browser }) => {
		const gestion = await pageSuper(browser);
		const un = await nouvelAgent(gestion);
		const deux = await nouvelAgent(gestion, 'Équipe 2');
		await gestion.context().close();

		const page = await pageAgent(browser, un.email);
		await page.goto('/echanges');
		await page
			.getByRole('navigation', { name: 'Murs' })
			.getByRole('link', { name: /^Équipe 1/ })
			.click();
		await expect(page.getByRole('heading', { level: 1, name: 'Équipe 1' })).toBeVisible();
		const texte = `Photo de la manœuvre ${nouvelleMarque()}`;
		await publier(page, { texte, photo: await photoFictive(page) });
		const image = publicationDe(page, texte).getByRole('img', { name: `Photo 1 sur 1, publiée par ${un.nom}` });
		await image.scrollIntoViewIfNeeded();
		await expect.poll(() => image.evaluate((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
		const adresse = (await image.getAttribute('src'))!;
		expect(adresse).toMatch(/^\/echanges\/photo\/\d+$/);
		const lue = await page.request.get(adresse);
		expect(lue.status()).toBe(200);
		expect(lue.headers()['content-type']).toBe('image/jpeg');
		await page.context().close();

		const autre = await pageAgent(browser, deux.email);
		expect((await autre.request.get(adresse)).status()).toBe(403);
		await autre.context().close();
	});

	test('prise de connaissance cochée puis changement de mur : la case masquée ne part pas, l’annonce est publiée', async ({ browser, page }) => {
		const gestion = await pageSuper(browser);
		const { email, fiche } = await nouvelAgent(gestion);
		// Chef de l'équipe 1 : il modère son mur d'équipe, pas Vie du centre.
		await nommer(gestion, fiche, 'Chef de garde');

		await connecter(page, email);
		await page.goto('/echanges/publier?mur=equipe:1');
		const formulaire = await formulairePret(page);
		await formulaire.getByRole('radio', { name: /^Annonce/ }).check();
		const casePrise = formulaire.getByLabel('Demander une prise de connaissance (annonce)');
		await casePrise.check();
		await formulaire.getByRole('radio', { name: /^Vie du centre/ }).check();
		await expect(casePrise).toBeHidden();
		await expect(casePrise).toBeDisabled();
		const texte = `Annonce ${nouvelleMarque()}`;
		await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
		await formulaire.getByRole('button', { name: 'Publier dans Vie du centre' }).click();
		await page.waitForURL(/\/echanges\/vie#publication-\d+$/);
		await expect(publicationDe(page, texte)).toBeVisible();

		await gestion.goto(fiche);
		const carte = await blocDeFiche(gestion, 'Rôles', (b) => b.getByRole('button', { name: 'Terminer' }));
		await carte.getByRole('checkbox', { name: 'Je confirme la fin du rôle Chef de garde (Équipe 1)' }).check();
		await carte.getByRole('button', { name: 'Terminer' }).click();
		await expect(carte.getByRole('status').first()).toHaveText('Rôle terminé');
		await gestion.context().close();
	});

	test('les envois du navigateur annoncent leur longueur : la garde de taille les laisse passer', async ({ browser, page }) => {
		const gestion = await pageSuper(browser);
		const { email } = await nouvelAgent(gestion);
		await gestion.context().close();
		const envois: Request[] = [];
		// Un envoi passé par le service worker apparaît deux fois : vu de la page, et tel qu'il part vraiment vers le serveur, seul à porter sa longueur.
		page.context().on('request', (r) => {
			if (r.method() === 'POST') envois.push(r);
		});
		await connecter(page, email);
		await page.goto('/echanges/vie');
		await publier(page, { texte: `Essai d’envoi ${nouvelleMarque()}`, photo: await photoFictive(page) });
		expect(envois.map((r) => new URL(r.url()).pathname + new URL(r.url()).search)).toEqual(expect.arrayContaining(['/connexion?/envoyer', '/echanges/publier?/publier']));
		for (const url of new Set(envois.map((r) => r.url()))) {
			const longueurs = await Promise.all(envois.filter((r) => r.url() === url).map(async (r) => (await r.allHeaders())['content-length']));
			expect(longueurs.some((l) => /^[1-9]\d*$/.test(l ?? '')), url).toBe(true);
		}
	});
});

test.describe('échanges à l’ordinateur', () => {
	test.use({ storageState: ETAT_CONNECTE });

	test('sur un mur, « À venir » : à droite à 1280 px, sous le mur à 1100 px (ordre du clavier), absent au téléphone', async ({ browser, page }) => {
		const aVenir = page.getByRole('heading', { level: 2, name: 'À venir' });
		const titre = page.getByRole('heading', { level: 1, name: 'Vie du centre' });
		if (test.info().project.name === 'telephone') {
			await page.goto('/echanges/vie');
			await expect(titre).toBeVisible();
			await expect(aVenir).toBeHidden();
			return;
		}
		// Plus tôt que les événements des autres tests (2099) : il fait partie des 3 prochains.
		const gestion = await pageSuper(browser);
		const marque = nouvelleMarque();
		await gestion.goto('/echanges/centre');
		await publier(gestion, { type: 'Événement', texte: `Manœuvre ${marque}`, debut: '2098-06-01T18:30', lieu: 'Caserne' });
		await gestion.context().close();

		await page.goto('/echanges/vie');
		await expect(page.getByRole('complementary', { name: 'Aujourd’hui' }).getByRole('link', { name: new RegExp(`Manœuvre ${marque}`) })).toBeVisible();
		expect((await aVenir.boundingBox())!.x).toBeGreaterThan((await titre.boundingBox())!.x + 200);
		await page.setViewportSize({ width: 1100, height: 900 });
		const bas = await page.locator('.mur').boundingBox();
		expect((await aVenir.boundingBox())!.y).toBeGreaterThan(bas!.y + bas!.height);
		await sansViolation(page);
	});
});

test.describe('échanges au clavier', () => {
	test.use({ storageState: ETAT_CONNECTE });

	test('publier : un refus met le focus sur le champ fautif, puis « J’aime » se bascule au clavier', async ({ page }) => {
		const texte = `Sortie vélo ${nouvelleMarque()}`;
		await page.goto('/echanges/publier?mur=vie');
		const formulaire = await formulairePret(page);
		const genre = formulaire.getByRole('radio', { name: /^Message/ });
		await genre.focus();
		// Les flèches passent d'un genre à l'autre.
		await page.keyboard.press('ArrowRight');
		await expect(formulaire.getByRole('radio', { name: /^Événement/ })).toBeChecked();
		await expect(formulaire.getByRole('button', { name: 'Publier dans Vie du centre' })).toBeVisible();
		await formulaire.getByLabel('Votre message', { exact: true }).focus();
		await page.keyboard.type(texte);
		const envoyer = formulaire.getByRole('button', { name: 'Publier dans Vie du centre' });
		await envoyer.focus();
		await page.keyboard.press('Enter');
		await expect(formulaire.getByText('Indiquez la date et l’heure.')).toBeVisible();
		await expect(formulaire.getByLabel('Date et heure')).toBeFocused();
		await expect(page.locator('div[role="alert"]')).toHaveText('La publication contient des erreurs.');

		await formulaire.getByLabel('Date et heure').fill('2099-07-14T09:00');
		await formulaire.getByLabel('Lieu', { exact: true }).focus();
		await page.keyboard.type('Parc des sports');
		await envoyer.focus();
		await page.keyboard.press('Enter');
		// Publiée : retour sur le mur, le focus sur la nouvelle publication.
		await page.waitForURL(/\/echanges\/vie#publication-\d+$/);
		await expect(publicationDe(page, texte)).toBeFocused();

		const jaime = publicationDe(page, texte).getByRole('button', { name: /^J’aime/ });
		await expect(jaime).toHaveAttribute('aria-pressed', 'false');
		await jaime.focus();
		await page.keyboard.press('Enter');
		await expect(jaime).toHaveAttribute('aria-pressed', 'true');
		await expect(jaime).toBeFocused();
		await page.keyboard.press('Space');
		await expect(jaime).toHaveAttribute('aria-pressed', 'false');

		// Commenter au clavier : le focus va sur le nouveau commentaire.
		await publicationDe(page, texte).getByRole('link', { name: 'Commenter' }).click();
		const champ = page.getByLabel('Votre commentaire');
		await expect(page.locator('#commenter')).toBeVisible();
		await champ.focus();
		const commentaire = `Je viens ${nouvelleMarque()}`;
		await page.keyboard.type(commentaire);
		// Entre le texte et le bouton, le champ des photos du commentaire.
		await page.keyboard.press('Tab');
		await expect(page.getByLabel('Photos', { exact: true })).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(page.getByRole('button', { name: 'Commenter' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.locator('div[role="status"]')).toHaveText('Commentaire publié.');
		await expect(page.locator('li', { hasText: commentaire })).toBeFocused();
	});
});

test.describe('agents', () => {
	test('un agent ordinaire n’ouvre pas une fiche : 403', async ({ browser }) => {
		const contexte = await browser.newContext({ storageState: ETAT_CONNECTE });
		const reponse = await (await contexte.newPage()).goto('/agents/1');
		expect(reponse!.status()).toBe(403);
		await contexte.close();
	});

	test('filtrer « À compléter » puis ouvrir une fiche : le filtre reste', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		// Sans grade ni date d'entrée, l'agent neuf est à compléter.
		const { nom } = await nouvelAgent(page);
		await page.goto('/agents');
		const filtre = page.getByRole('button', { name: /^À compléter/ });
		await filtre.click();
		await expect(page).toHaveURL(/[?&]filtre=a-completer/);
		await expect(filtre).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('link', { name: nom, exact: true }).click();
		await expect(page).toHaveURL(/\/agents\/\d+\?.*filtre=a-completer/);
		await expect(page.getByRole('heading', { level: 1, name: nom })).toBeVisible();
		// Sur téléphone, la liste est cachée derrière la fiche : le filtre y reste choisi.
		await expect(page.getByRole('button', { name: /^À compléter/, includeHidden: true })).toHaveAttribute('aria-pressed', 'true');
		await page.context().close();
	});

	test('filtrer « À compléter », enregistrer une fiche : le filtre reste, l’agent suivant s’ouvre', async ({ browser }, testInfo) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const premier = await nouvelAgent(page);
		const second = await nouvelAgent(page);
		await page.goto('/agents?filtre=a-completer');
		await page.getByRole('link', { name: premier.nom, exact: true }).click();
		await expect(page.getByRole('heading', { level: 1, name: premier.nom })).toBeVisible();
		const bloc = await blocDeFiche(page, 'Identité et contact', (b) => b.getByLabel('Téléphone', { exact: true }));
		await bloc.getByLabel('Téléphone', { exact: true }).fill('06 00 00 00 01');
		await bloc.getByRole('button', { name: 'Enregistrer' }).click();
		await expect(page.getByText('Fiche enregistrée')).toBeVisible();
		await expect(page).toHaveURL(/filtre=a-completer/);
		await expect(page.getByRole('button', { name: /^À compléter/, includeHidden: true })).toHaveAttribute('aria-pressed', 'true');
		// Sur téléphone, la liste est derrière la fiche : « ‹ Agents » la rend, filtrée.
		if (testInfo.project.name === 'telephone') {
			await page.getByRole('link', { name: 'Retour : Agents' }).click();
			await expect(page).toHaveURL(/\/agents\?filtre=a-completer$/);
		} else {
			await expect(page.getByRole('link', { name: 'Retour : Agents' })).toBeHidden();
		}
		await expect(page.getByRole('button', { name: /^À compléter/ })).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('link', { name: second.nom, exact: true }).click();
		await expect(page.getByRole('heading', { level: 1, name: second.nom })).toBeVisible();
		await expect(page).toHaveURL(/\/agents\/\d+\?filtre=a-completer$/);
		await page.context().close();
	});

	test('la fiche au clavier : un bloc s’ouvre (Entrée) et se ferme (Espace)', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		await page.goto(await ficheDe(page, 'Alice Martin'));
		const bouton = page.getByRole('button', { name: /^Identité et contact/ });
		const champ = page.locator('section').filter({ has: bouton }).getByRole('textbox').first();
		await expect(champ).toBeHidden();
		// Tant que la page n'est pas prête, Entrée ne fait rien : on recommence.
		await expect(async () => {
			await bouton.focus();
			if ((await bouton.getAttribute('aria-expanded')) === 'false') await page.keyboard.press('Enter');
			await expect(bouton).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
		}).toPass();
		await expect(champ).toBeVisible();
		await page.keyboard.press('Space');
		await expect(bouton).toHaveAttribute('aria-expanded', 'false');
		await expect(champ).toBeHidden();
		await page.context().close();
	});

	test('le super administrateur ajoute un agent, puis le déclare parti : il quitte la vue des agents', async ({ browser }) => {
		const gestion = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const agent = await (await browser.newContext({ storageState: ETAT_CONNECTE })).newPage();
		const { nom } = await nouvelAgent(gestion);

		await gestion.goto(await ficheDe(gestion, nom));
		await agent.goto('/agents');
		await ouvrirEquipe(agent);
		await expect(agent.getByText(nom)).toBeVisible();

		const depart = await blocDeFiche(gestion, 'Départ du centre', (b) => b.getByLabel('Je confirme'));
		await depart.getByLabel('Je confirme').check();
		await depart.getByRole('button', { name: 'Déclarer le départ' }).click();
		await expect(gestion.getByText('Statut enregistré')).toBeVisible();
		// Le statut s'affiche dans l'en-tête de la fiche (sur ordinateur, la liste a aussi son titre).
		await expect(gestion.locator('header', { has: gestion.getByRole('heading', { level: 1, name: nom }) })).toContainText('Parti');

		await agent.reload();
		await expect(agent.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();
		await expect(agent.getByText(nom)).toHaveCount(0);
	});
});

test.describe('qui fait quoi', () => {
	test('un agent ordinaire : /nominations mène à Qui fait quoi, qu’il lit sans aucun geste', async ({ browser }) => {
		const contexte = await browser.newContext({ storageState: ETAT_CONNECTE });
		const page = await contexte.newPage();
		await page.goto('/nominations');
		await expect(page).toHaveURL(/\/comites$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Qui fait quoi' })).toBeVisible();
		await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
		await expect(page.getByRole('link', { name: /^Nommer/ })).toHaveCount(0);
		await expect(page.getByRole('heading', { name: 'À pourvoir' })).toHaveCount(0);
		await contexte.close();
	});

	test('nommer sur une ligne « À pourvoir », remplacer, puis finir un mandat', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const premier = await nouvelAgent(page);
		const second = await nouvelAgent(page);
		const role = `Référent essai ${nouvelleMarque()}`;
		// Une fonction neuve, que personne ne tient : elle est à pourvoir.
		await page.goto('/reglages/roles/nouveau?modele=vierge');
		await page.getByLabel('Nom', { exact: true }).fill(role);
		await page.getByRole('switch', { name: 'Doit toujours être tenu', exact: true }).check();
		await page.getByRole('radio', { name: /^Tout le centre/ }).check();
		await page.getByRole('button', { name: 'Créer le rôle' }).click();
		await expect(page).toHaveURL(/\/reglages\/roles\/\d+\?nouveau$/);
		await expect(page.getByText('Qui le tiendra ?', { exact: true })).toBeVisible();

		await page.goto('/comites');
		await page.waitForLoadState('networkidle');
		const aPourvoir = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'À pourvoir' }) });
		await aPourvoir.getByRole('link', { name: `Nommer (${role})`, exact: true }).click();
		const nommer = page.getByRole('dialog', { name: 'Nommer', exact: true });
		await expect(nommer.getByText(role, { exact: true })).toBeVisible();
		await nommer.getByLabel('Agent', { exact: true }).selectOption({ label: `${premier.nom} (Équipe 1)` });
		// Un mandat commencé il y a longtemps : le remplacement le finira hier.
		await nommer.getByLabel('À partir du', { exact: true }).fill('2025-01-01');
		await nommer.getByRole('button', { name: 'Nommer', exact: true }).click();
		await expect(nommer).toHaveCount(0);
		await expect(page.getByText('Nomination enregistrée.', { exact: true })).toBeVisible();
		await expect(aPourvoir.getByRole('link', { name: `Nommer (${role})`, exact: true })).toHaveCount(0);

		// Remplacer, à partir d'aujourd'hui : le mandat en cours finit hier, le nouveau titulaire commence aujourd'hui.
		await ouvrirGroupe(page, 'Autres rôles toujours tenus');
		await page.getByRole('link', { name: new RegExp(`^${premier.nom}`) }).click();
		const volet = page.getByRole('dialog', { name: premier.nom, exact: true });
		await expect(volet.getByText(role, { exact: true })).toBeVisible();
		// « Remplacer » déplie le formulaire sur place, puis passe en secondaire : seul « Confirmer le remplacement » reste rouge.
		await expect(volet.getByRole('button', { name: 'Remplacer', exact: true })).toHaveClass(/\bprincipal\b/);
		await volet.getByRole('button', { name: 'Remplacer', exact: true }).click();
		await expect(volet.getByRole('button', { name: 'Remplacer', exact: true })).toHaveAttribute('aria-expanded', 'true');
		await expect(volet.getByRole('button', { name: 'Remplacer', exact: true })).toHaveClass(/\bsecondaire\b/);
		await expect(volet.getByRole('button', { name: 'Confirmer le remplacement', exact: true })).toHaveClass(/\bprincipal\b/);
		await volet.getByLabel('Nouveau titulaire', { exact: true }).selectOption({ label: `${second.nom} (Équipe 1)` });
		await volet.getByRole('button', { name: 'Confirmer le remplacement', exact: true }).click();
		await expect(volet).toHaveCount(0);
		await expect(page.getByText('Remplacement enregistré.', { exact: true })).toBeVisible();
		// Le groupe reste ouvert : l'ancien titulaire n'y est plus, le nouveau oui.
		await expect(page.getByRole('link', { name: new RegExp(`^${premier.nom}`) })).toHaveCount(0);
		const ligne = page.getByRole('link', { name: new RegExp(`^${second.nom}`) });
		await expect(ligne).toBeVisible();

		// Finir le mandat : un geste visible et grave, qui déplie sa confirmation sur place.
		await ligne.click();
		const sien = page.getByRole('dialog', { name: second.nom, exact: true });
		await expect(sien.getByText('Plus', { exact: true })).toHaveCount(0);
		await expect(sien.getByLabel('Je confirme', { exact: true })).toBeHidden();
		await sien.getByRole('button', { name: 'Finir le mandat', exact: true }).click();
		await sien.getByRole('button', { name: 'Confirmer la fin du mandat', exact: true }).click();
		await expect(sien.getByText('Cochez « Je confirme » pour finir le mandat.', { exact: true })).toBeVisible();
		await sien.getByLabel('Je confirme', { exact: true }).check();
		await sien.getByRole('button', { name: 'Confirmer la fin du mandat', exact: true }).click();
		await expect(sien).toHaveCount(0);
		await expect(page.getByText('Fin du mandat enregistrée.', { exact: true })).toBeVisible();
		await page.context().close();
	});

	test('les volets au clavier : le focus y entre, Échap ferme et le rend au lien', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		await page.goto('/comites');
		await page.waitForLoadState('networkidle');
		await ouvrirGroupe(page, 'Autres rôles');
		const ouvrir = page.getByRole('link', { name: 'Ajouter (Référent pharmacie)', exact: true });
		const volet = page.getByRole('dialog', { name: 'Nommer', exact: true });
		await ouvrir.focus();
		await page.keyboard.press('Enter');
		await expect(volet.getByRole('heading', { level: 2, name: 'Nommer', exact: true })).toBeFocused();
		// Refus du serveur : l'erreur dans le volet, qui reste ouvert.
		await volet.getByRole('button', { name: 'Nommer', exact: true }).click();
		await expect(volet.getByText('Choisissez un agent.', { exact: true })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(volet).toHaveCount(0);
		await expect(ouvrir).toBeFocused();
		await page.context().close();
	});

	test('le super administrateur nomme un agent chef de son équipe depuis sa fiche : tous le voient, puis il termine le rôle', async ({ browser }) => {
		const gestion = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const agent = await (await browser.newContext({ storageState: ETAT_CONNECTE })).newPage();
		const { nom } = await nouvelAgent(gestion);
		const carte = await blocDeFiche(gestion, 'Rôles', (b) => b.locator('summary', { hasText: 'Nommer à un rôle' }));
		await carte.locator('summary', { hasText: 'Nommer à un rôle' }).click();
		const formulaire = carte.locator('form[action^="?/attribuer"]');

		// Le rôle d'équipe fait apparaître le choix de l'équipe.
		await formulaire.getByLabel('Rôle', { exact: true }).selectOption({ label: 'Chef de garde' });
		await expect(formulaire.getByRole('combobox', { name: 'Équipe' })).toBeVisible();
		await expect(formulaire.getByLabel('Rôle', { exact: true }).locator('option:checked')).toHaveText('Chef de garde');
		await formulaire.getByRole('combobox', { name: 'Équipe' }).selectOption({ label: 'Équipe 1' });
		await formulaire.getByRole('button', { name: 'Nommer', exact: true }).click();
		await expect(formulaire.getByRole('status')).toHaveText('Nomination enregistrée.');
		// Dans la liste du bloc (le résumé du bloc porte le même nom).
		await expect(carte.getByRole('list').getByText('Chef de garde (Équipe 1)', { exact: true })).toBeVisible();

		await agent.goto('/agents');
		await ouvrirEquipe(agent);
		await expect(agent.getByRole('listitem').filter({ hasText: nom })).toContainText('Rôles : Chef de garde (Équipe 1)');

		// Changer la date de fin : le rôle reste, avec sa nouvelle fin.
		await carte.getByLabel('Nouvelle date de fin : Chef de garde (Équipe 1)').fill('2099-12-31');
		await carte.getByRole('button', { name: 'Changer la date de fin' }).click();
		await expect(carte.getByRole('status').first()).toHaveText('Date de fin enregistrée');
		await expect(carte.getByText('au 31/12/2099')).toBeVisible();

		await carte.getByRole('checkbox', { name: 'Je confirme la fin du rôle Chef de garde (Équipe 1)' }).check();
		await carte.getByRole('button', { name: 'Terminer' }).click();
		await expect(carte.getByRole('status').first()).toHaveText('Rôle terminé');
		await expect(carte.getByText('Aucun rôle en cours.', { exact: true })).toBeVisible();

		await agent.reload();
		await ouvrirEquipe(agent);
		await expect(agent.getByRole('listitem').filter({ hasText: nom })).not.toContainText('Rôles');
		await gestion.context().close();
		await agent.context().close();
	});
});

test.describe('anomalie', () => {
	// Un agent du centre : il prend en charge, met en attente, répare (clore est réservé à qui traite).
	test.use({ storageState: ETAT_CONNECTE });
	test('« Mettre en attente » et « Réparée » en panneaux : focus au titre, Échap ferme et rend le focus, l’envoi ferme', async ({ page }) => {
		await page.goto('/engins/anomalies/signaler?engin=1');
		await page.waitForLoadState('networkidle');
		await page.getByLabel('Le problème').fill(`Rétroviseur ${nouvelleMarque()}`);
		await page.getByRole('button', { name: 'Signaler' }).click();
		await expect(page).toHaveURL(/\/engins\/anomalies\/\d+\?signalee$/);
		await page.waitForLoadState('networkidle');
		await expect(page.locator('textarea, input[name="texte"]')).toHaveCount(0);

		const attente = page.getByRole('link', { name: 'Mettre en attente' });
		await attente.focus();
		await page.keyboard.press('Enter');
		const panneau = page.getByRole('dialog', { name: 'Mettre en attente' });
		await expect(panneau).toBeVisible();
		await expect(panneau.getByRole('heading', { level: 2, name: 'Mettre en attente' })).toBeFocused();
		await sansViolation(page);
		await page.keyboard.press('Escape');
		await expect(panneau).toHaveCount(0);
		await expect(attente).toBeFocused();

		await page.getByRole('link', { name: 'Réparée' }).click();
		const reparee = page.getByRole('dialog', { name: 'Réparée' });
		await reparee.getByLabel(/^Ce qui a été fait/).fill('Vis resserrée');
		await sansViolation(page);
		await reparee.getByRole('button', { name: 'Enregistrer la réparation' }).click();
		await expect(reparee).toHaveCount(0);
		await expect(page.locator('#titre-suivi')).toBeFocused();
		await expect(page.getByRole('status').filter({ hasText: 'Réparation enregistrée.' })).toHaveCount(1);
		await expect(page.getByText('Vis resserrée')).toBeVisible();
		await expect(page).not.toHaveURL(/panneau/);
	});
});

test.describe('cases à cocher', () => {
	test.use({ colorScheme: 'dark' });
	// Chaque case visible : dessinée (24 px), sur une ligne de 44 px, en tirets si elle est grisée. Rend le nombre de grisées.
	async function verifier(page: Page, chemin: string): Promise<number> {
		await page.goto(chemin);
		await page.waitForLoadState('networkidle');
		await toutOuvrir(page);
		// Les interrupteurs ont leur propre forme (Interrupteur.svelte) : vérifiés à part.
		const cases = await page.locator('input[type="checkbox"]:not([role="switch"]):visible').evaluateAll((liste) =>
			liste.map((c) => {
				const style = getComputedStyle(c);
				const ligne = (c.closest('label') ?? c).getBoundingClientRect();
				return { appearance: style.appearance, largeur: c.getBoundingClientRect().width, ligne: ligne.height, grisee: (c as HTMLInputElement).disabled, bord: style.borderTopStyle };
			})
		);
		expect(cases.length, chemin).toBeGreaterThan(0);
		for (const c of cases) {
			expect(c, chemin).toMatchObject({ appearance: 'none', largeur: 24, bord: c.grisee ? 'dashed' : 'solid' });
			expect(c.ligne, chemin).toBeGreaterThanOrEqual(44);
		}
		return cases.filter((c) => c.grisee).length;
	}

	test('réglages : dessinées, sur une ligne de 44 px, grisées en tirets', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER, colorScheme: 'dark' })).newPage();
		// Le rôle système a ses cases d'administration grisées.
		expect(await verifier(page, `/reglages/roles/${await idReglage(page, 'roles', 'Chef de centre')}`)).toBeGreaterThan(0);
		await verifier(page, `/reglages/roles/${await idRole(page, 'Référent engins')}`);
		await verifier(page, '/reglages/aptitudes');
		await page.context().close();
	});

	test('mon profil : des interrupteurs, chacun sur une ligne de 44 px au moins', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_CONNECTE, colorScheme: 'dark' })).newPage();
		await page.goto('/profil');
		await page.waitForLoadState('networkidle');
		const lignes = await page.getByRole('switch').evaluateAll((liste) => liste.map((c) => (c.closest('label') ?? c).getBoundingClientRect().height));
		expect(lignes).toHaveLength(3);
		for (const h of lignes) expect(h).toBeGreaterThanOrEqual(44);
		await page.context().close();
	});
});

test.describe('réglages', () => {
	test('un agent ordinaire n’ouvre pas les réglages : 403', async ({ browser }) => {
		const contexte = await browser.newContext({ storageState: ETAT_CONNECTE });
		const reponse = await (await contexte.newPage()).goto('/reglages');
		expect(reponse!.status()).toBe(403);
		await contexte.close();
	});

	test('le super administrateur crée un comité, puis un rôle qu’il attribue, règle un domaine, puis dissout le comité : le chef de centre attribue', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const marque = nouvelleMarque();
		const comite = `Comité sport ${marque}`;
		const role = `Référent sport ${marque}`;

		await page.goto('/reglages');
		await page.getByRole('link', { name: 'Nouveau comité' }).click();
		await page.getByLabel('Nom', { exact: true }).fill(comite);
		await page.getByLabel('Thème').fill('sport');
		await page.getByRole('button', { name: 'Créer le comité' }).click();
		await expect(page).toHaveURL(/\/reglages\/comites\/\d+\?nouveau$/);
		await expect(page.getByRole('heading', { level: 1, name: comite })).toBeVisible();
		const pageComite = page.url();

		await page.goto('/reglages/roles/nouveau');
		await page.getByRole('link', { name: /Vierge/ }).click();
		await page.getByLabel('Nom', { exact: true }).fill(role);
		await page.getByRole('radio', { name: /^Tout le centre/ }).check();
		await page.getByLabel('Qui nomme', { exact: true }).selectOption({ label: `Le comité « ${comite} »` });
		// L'icône est repliée : « Changer d'icône » déplie la grille, un choix la referme.
		const changer = page.getByRole('button', { name: 'Changer d’icône', exact: true });
		await changer.click();
		await expect(changer).toHaveAttribute('aria-expanded', 'true');
		await page.getByRole('radio', { name: 'Ballon', exact: true }).click();
		await expect(changer).toHaveAttribute('aria-expanded', 'false');
		await expect(page.getByRole('radio', { name: 'Ballon', exact: true, includeHidden: true })).toBeChecked();
		await expect(page.locator('fieldset.icones .choisie')).toHaveText('Ballon');
		await page.getByRole('button', { name: 'Créer le rôle' }).click();
		await expect(page).toHaveURL(/\/reglages\/roles\/\d+\?nouveau$/);
		await expect(page.getByRole('heading', { level: 1, name: role })).toBeVisible();
		await expect(page.getByText(`nommé par le comité « ${comite} »`)).toBeVisible();

		// Un domaine changé : la barre le dit avant l'enregistrement.
		const { groupe: stock } = await domaineOuvert(page, 'Stock et pharmacie');
		await stock.getByRole('radio', { name: 'Gérer' }).check();
		await expect(page.getByText('1 domaine modifié, pas encore enregistré')).toBeVisible();
		await expect(page.locator('main .en-tete-role').getByText('Personnalisé', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
		await expect(page.getByText(`Le rôle « ${role} » est enregistré.`)).toBeVisible();
		const pageRole = page.url();

		// D'un rôle à l'autre sans recharger (la liste des réglages, à l'ordinateur) : l'icône affichée suit le rôle ouvert.
		const autre = page.locator('main a', { hasText: 'Référent engins' }).first();
		if (await autre.isVisible()) {
			await autre.click();
			await expect(page.getByRole('heading', { level: 1, name: 'Référent engins', exact: true })).toBeVisible();
			await expect(page.locator('fieldset.icones .choisie')).toHaveText('Camion');
			await page.goto(pageRole);
		}

		// Sur la fiche du comité, l'icône du mur est repliée ; la choisir referme la grille.
		await page.goto(pageComite);
		await page.waitForLoadState('networkidle');
		const icone = page.locator('fieldset.icones');
		const changerMur = icone.getByRole('button', { name: 'Changer d’icône', exact: true });
		await expect(icone.getByRole('radio', { name: 'Sifflet', exact: true })).toBeHidden();
		// Au clavier : les flèches parcourent sans refermer ; Entrée choisit et referme sans envoyer le formulaire ; Espace aussi.
		for (const touche of ['Enter', 'Space']) {
			await changerMur.click();
			await page.keyboard.press('Tab');
			await page.keyboard.press('ArrowRight');
			await expect(changerMur).toHaveAttribute('aria-expanded', 'true');
			await page.keyboard.press(touche);
			await expect(changerMur).toHaveAttribute('aria-expanded', 'false');
			await expect(changerMur).toBeFocused();
		}
		await expect(page.getByText(`Le comité « ${comite} » est enregistré.`, { exact: true })).toHaveCount(0);
		await changerMur.click();
		await icone.getByRole('radio', { name: 'Sifflet', exact: true }).click();
		await expect(changerMur).toHaveAttribute('aria-expanded', 'false');
		await expect(changerMur).toBeFocused();
		await expect(icone.locator('.choisie')).toHaveText('Sifflet');
		await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
		await expect(page.getByText(`Le comité « ${comite} » est enregistré.`, { exact: true })).toBeVisible();
		await expect(page.locator('fieldset.icones .choisie')).toHaveText('Sifflet');

		await page.locator('summary', { hasText: 'Dissoudre le comité' }).click();
		await page.getByLabel('Je confirme').check();
		await page.getByRole('button', { name: 'Dissoudre le comité' }).click();
		await expect(page.getByText('Le comité est dissous.')).toBeVisible();
		await page.goto(pageRole);
		await expect(page.getByText('nommé par le chef de centre')).toBeVisible();
		await page.context().close();
	});

	test('la portée change à l’écran : les droits réservés au centre se grisent et se décochent, puis reviennent', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const role = `Référent portée ${nouvelleMarque()}`;
		await page.goto('/reglages/roles/nouveau?modele=vierge');
		await page.getByLabel('Nom', { exact: true }).fill(role);
		await page.getByRole('radio', { name: /^Tout le centre/ }).check();
		await page.getByRole('button', { name: 'Créer le rôle' }).click();
		await expect(page).toHaveURL(/\/reglages\/roles\/\d+\?nouveau$/);
		await page.waitForLoadState('networkidle');
		await toutOuvrir(page);

		const admin = page.locator('fieldset.admin');
		const acces = admin.getByLabel('Gérer les accès');
		const nommer = admin.getByLabel('Nommer');
		await acces.check();
		await expect(admin.getByText('Gérer les accès, les comités et les rôles est réservé')).toHaveCount(0);

		await page.getByRole('radio', { name: /^Chaque équipe/ }).check();
		await expect(acces).toBeDisabled();
		await expect(acces).not.toBeChecked();
		await expect(nommer).toBeEnabled();
		await expect(admin.getByText('Gérer les accès, les comités et les rôles est réservé')).toBeVisible();

		await page.getByRole('radio', { name: /^Tout le centre/ }).check();
		await expect(acces).toBeEnabled();
		await expect(acces).toBeChecked();
		await expect(admin.getByText('Gérer les accès, les comités et les rôles est réservé')).toHaveCount(0);

		// Enregistré en équipe : la case retirée ne part pas, et le serveur accepte.
		await page.getByRole('radio', { name: /^Chaque équipe/ }).check();
		await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
		await expect(page.getByText(`Le rôle « ${role} » est enregistré.`)).toBeVisible();
		await expect(page.locator('fieldset.admin').getByLabel('Gérer les accès')).toBeDisabled();

		// En bas de page, « Archiver le rôle » se voit sans menu et demande toujours « Je confirme ».
		await expect(page.getByRole('button', { name: 'Plus', exact: true })).toHaveCount(0);
		const archiver = page.getByRole('button', { name: 'Archiver le rôle', exact: true });
		const confirmer = page.getByRole('button', { name: 'Confirmer l’archivage', exact: true });
		if ((await archiver.getAttribute('aria-expanded')) === 'false') await archiver.click();
		await expect(confirmer).toBeVisible();
		await confirmer.click();
		await expect(page.getByText('Cochez « Je confirme » pour continuer.', { exact: true })).toBeVisible();
		await page.locator('form#archiver').getByLabel('Je confirme', { exact: true }).check();
		await page.getByRole('button', { name: 'Confirmer l’archivage', exact: true }).click();
		await expect(page.getByText('Ce rôle est archivé. Il ne se modifie plus.', { exact: true })).toBeVisible();
		await page.context().close();
	});

	test('le super administrateur crée « Référent pharmacie » depuis son modèle, s’en écarte, revient au modèle et enregistre', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		// Le jeu de départ a déjà un « Référent pharmacie » : les noms sont uniques.
		const role = `Référent pharmacie ${nouvelleMarque()}`;
		const entete = page.locator('main .en-tete-role');
		const barre = barreDe(page);

		await page.goto('/reglages');
		await page.getByRole('link', { name: 'Nouveau rôle' }).click();
		await page.getByRole('link', { name: /^Référent pharmacie.*Stock et pharmacie/ }).click();
		await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Référent pharmacie');
		await page.getByLabel('Nom', { exact: true }).fill(role);
		await page.getByRole('button', { name: 'Créer le rôle' }).click();
		await expect(page).toHaveURL(/\/reglages\/roles\/\d+\?nouveau$/);
		await expect(page.getByRole('heading', { level: 1, name: role })).toBeVisible();
		await expect(entete.getByText('Créé à partir du modèle Référent pharmacie')).toBeVisible();
		await expect(entete.getByText('Personnalisé', { exact: true })).toHaveCount(0);

		const { groupe: stock } = await domaineOuvert(page, 'Stock et pharmacie');
		await expect(stock.getByRole('radio', { name: 'Gérer' })).toBeChecked();
		await stock.getByRole('radio', { name: 'Rien de plus' }).check();
		await expect(barre).toHaveText('1 domaine modifié, pas encore enregistré');
		await expect(entete.getByText('Personnalisé', { exact: true })).toBeVisible();

		await stock.getByRole('button', { name: /Revenir au modèle \(Gérer\)/ }).click();
		await expect(stock.getByRole('radio', { name: 'Gérer' })).toBeChecked();
		await expect(barre).toHaveText('');
		await expect(entete.getByText('Personnalisé', { exact: true })).toHaveCount(0);
		await expect(stock.getByRole('button', { name: /Revenir au modèle/ })).toHaveCount(0);

		await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
		await expect(page.getByText(`Le rôle « ${role} » est enregistré.`)).toBeVisible();
		await page.reload();
		await expect(entete.getByText('Créé à partir du modèle Référent pharmacie')).toBeVisible();
		await expect(entete.getByText('Personnalisé', { exact: true })).toHaveCount(0);
		await page.context().close();
	});

	test('au clavier : un groupe s’ouvre et se ferme (Entrée, Espace), les flèches changent de niveau et la barre le dit', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		// Rien n'est enregistré : le rôle du jeu de départ reste tel quel.
		await page.goto(`/reglages/roles/${await idReglage(page, 'roles', 'Référent engins')}`);
		const { bouton: boutonStock, groupe: stock } = await domaineOuvert(page, 'Stock et pharmacie');
		const barre = barreDe(page);

		// Groupe : du domaine Messagerie, Tab mène au bouton « Administration de l'appli » (après les niveaux si le domaine est ouvert).
		const messagerie = page.getByRole('button', { name: /^Messagerie/ });
		const admin = page.getByRole('button', { name: /^Administration de l’appli/ });
		const caseAcces = page.getByRole('checkbox', { name: 'Gérer les accès' });
		await messagerie.focus();
		if ((await messagerie.getAttribute('aria-expanded')) === 'true') await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await expect(admin).toBeFocused();
		await expect(admin).toHaveAttribute('aria-expanded', 'false');
		await expect(caseAcces).toBeHidden();
		await page.keyboard.press('Enter');
		await expect(admin).toHaveAttribute('aria-expanded', 'true');
		await expect(caseAcces).toBeVisible();
		await page.keyboard.press('Space');
		await expect(admin).toHaveAttribute('aria-expanded', 'false');
		await expect(caseAcces).toBeHidden();
		await page.keyboard.press('Space');
		await expect(admin).toHaveAttribute('aria-expanded', 'true');

		// Niveaux : Tab entre dans le groupe sur le niveau choisi, les flèches changent le choix.
		await boutonStock.focus();
		await page.keyboard.press('Tab');
		await expect(stock.getByRole('radio', { name: 'Rien de plus' })).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(stock.getByRole('radio', { name: 'Gérer' })).toBeFocused();
		await expect(stock.getByRole('radio', { name: 'Gérer' })).toBeChecked();
		await expect(barre).toHaveText('1 domaine modifié, pas encore enregistré');
		await expect(boutonStock).toHaveAccessibleName(/Gérer, modifié/);

		const boutonEngins = page.getByRole('button', { name: /^Engins et anomalies/ });
		const engins = page.locator('main section').filter({ has: boutonEngins });
		await boutonEngins.focus();
		if ((await boutonEngins.getAttribute('aria-expanded')) === 'false') await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await expect(engins.getByRole('radio', { name: 'Gérer' })).toBeFocused();
		await page.keyboard.press('ArrowLeft');
		await expect(engins.getByRole('radio', { name: 'Rien de plus' })).toBeChecked();
		await expect(barre).toHaveText('2 domaines modifiés, pas encore enregistrés');

		// Revenir au niveau de départ efface le message.
		await page.keyboard.press('ArrowRight');
		await boutonStock.focus();
		await page.keyboard.press('Tab');
		await page.keyboard.press('ArrowLeft');
		await expect(stock.getByRole('radio', { name: 'Rien de plus' })).toBeChecked();
		await expect(barre).toHaveText('');
		await page.context().close();
	});
});

test.describe('fichier de l’effectif', () => {
	test('un agent ordinaire n’ouvre pas le fichier de l’effectif : 403', async ({ browser }) => {
		const contexte = await browser.newContext({ storageState: ETAT_CONNECTE });
		const reponse = await (await contexte.newPage()).goto('/agents/fichier');
		expect(reponse!.status()).toBe(403);
		await contexte.close();
	});

	test('le super administrateur importe 2 arrivées depuis le modèle, puis un export amputé d’une ligne : « 1 départ » en tête', async ({ browser }) => {
		const page = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		await ouvrirFichier(page);
		const modele = await telecharger(page, 'Télécharger le modèle vierge');
		expect(modele.nom).toBe('modele-effectif.xlsx');
		expect(modele.lu.lignes).toEqual([]);
		expect(modele.lu.repere).toBeNull();

		const marque = nouvelleMarque();
		const entetes = modele.lu.entetes;
		await deposer(page, await classeur(entetes, [arrivee(entetes, marque, 'Yanis'), arrivee(entetes, marque, 'Zoe')], null));
		await expect(page.getByRole('heading', { level: 3, name: 'Aucun départ' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 3, name: '2 arrivées' })).toBeVisible();

		// Les opérations attendent : on voit l'application en cours et on tente de quitter.
		let ouvrir!: () => void;
		const barriere = new Promise<void>((r) => (ouvrir = r));
		await page.route('**/agents/fichier/operation', async (route) => {
			await barriere;
			await route.continue();
		});
		await page.getByRole('button', { name: "Valider l'import" }).click();
		await expect(page.getByRole('heading', { level: 2, name: 'Application en cours' })).toBeFocused();

		let question = '';
		page.once('dialog', async (dialogue) => {
			question = dialogue.message();
			await dialogue.dismiss();
		});
		await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Caserne' }).click();
		await expect.poll(() => question).toBe("L'import est en cours. Quitter l'arrêtera. Quitter quand même ?");
		await expect(page).toHaveURL(/\/agents\/fichier$/);
		await expect(page.getByRole('heading', { level: 2, name: 'Application en cours' })).toBeVisible();

		ouvrir();
		await expect(page.getByRole('heading', { level: 2, name: 'Compte rendu' })).toBeFocused();
		const compteRendu = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'Compte rendu' }) });
		await expect(compteRendu.getByRole('heading', { level: 3 })).toHaveCount(0);
		await expect(compteRendu).toContainText('Réexportez avant le prochain import.');
		await sansViolation(page);

		await page.goto(`/agents?texte=Import${marque}`);
		await expect(page.getByRole('link', { name: `Yanis Import${marque}`, exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: `Zoe Import${marque}`, exact: true })).toBeVisible();

		// Exporter, retirer Yanis, réimporter : son départ vient en tête de l'aperçu.
		await ouvrirFichier(page);
		const exporte = await telecharger(page, "Exporter l'effectif");
		expect(exporte.nom).toMatch(/^effectif-\d{4}-\d{2}-\d{2}\.xlsx$/);
		expect(exporte.lu.repere).not.toBeNull();
		const email = exporte.lu.entetes.indexOf('E-mail');
		const lignes = exporte.lu.lignes.map((l) => l.cellules);
		expect(lignes.filter((l) => l[email]!.endsWith(`.${marque}@exemple.fr`))).toHaveLength(2);
		// Chaque colonne à sa place, sur le vrai moteur D1 (deux colonnes « nom » s'y écrasaient).
		const zoe = lignes.find((l) => l[email] === `zoe.${marque}@exemple.fr`)!;
		expect(zoe[exporte.lu.entetes.indexOf('Nom')]).toBe(`Import${marque}`);
		expect(zoe[exporte.lu.entetes.indexOf('Profil')]).toBe('Agent');
		const ampute = lignes.filter((l) => l[email] !== `yanis.${marque}@exemple.fr`);
		await deposer(page, await classeur(exporte.lu.entetes, ampute, exporte.lu.repere));

		const apercu = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: "Aperçu de l'import" }) });
		await expect(apercu.getByRole('heading', { level: 3 }).first()).toHaveText('1 départ');
		await expect(apercu.getByRole('listitem').first()).toHaveText(`Yanis Import${marque}`);
		// Relu sans changement, le reste de l'export ne modifie personne.
		await expect(apercu.getByRole('heading', { level: 3, name: /modification/ })).toHaveCount(0);
		await page.getByRole('button', { name: "Abandonner l'import" }).click();
		await expect(apercu).toHaveCount(0);
		await page.context().close();
	});
});

test.describe('casquettes', () => {
	test('plusieurs rôles : on change de casquette au clavier, la choisie est marquée', async ({ browser, page }) => {
		const gestion = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const agent = await nouvelAgent(gestion);
		await nommer(gestion, agent.fiche, 'Référent pharmacie');
		await gestion.context().close();

		await connecter(page, agent.email);
		const casquettes = page.getByRole('navigation', { name: 'Casquettes' });
		const astreinte = casquettes.getByRole('link', { name: 'Mon astreinte' });
		const pharmacie = casquettes.getByRole('link', { name: 'Référent pharmacie' });
		await expect(astreinte).toHaveAttribute('aria-current', 'true');
		await expect(pharmacie).not.toHaveAttribute('aria-current');
		await sansViolation(page);

		await astreinte.focus();
		await page.keyboard.press('Tab');
		await expect(pharmacie).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/[?&]casquette=role/);
		await expect(pharmacie).toHaveAttribute('aria-current', 'true');
		await expect(astreinte).not.toHaveAttribute('aria-current');
		await expect(page.getByRole('heading', { level: 2, name: 'Ce que ce rôle permet' })).toBeVisible();
	});

	test('cinq casquettes : la ligne défile seule, la page ne déborde pas, chacune s’atteint au clavier', async ({ browser, page }) => {
		const gestion = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const agent = await nouvelAgent(gestion);
		for (const role of ['Chef de garde', 'Référent engins', 'Référent pharmacie', 'Membre de comité']) await nommer(gestion, agent.fiche, role);
		await gestion.context().close();

		await connecter(page, agent.email);
		const liens = page.getByRole('navigation', { name: 'Casquettes' }).getByRole('link');
		await expect(liens).toHaveText([/Chef de garde \(Équipe 1\)/, /Mon astreinte/, /Référent engins/, /Référent pharmacie/, /Amicale/]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

		await liens.first().focus();
		for (let i = 0; i < 5; i++) {
			if (i > 0) await page.keyboard.press('Tab');
			await expect(liens.nth(i)).toBeFocused();
			await expect(liens.nth(i)).toBeInViewport();
		}
		await page.keyboard.press('Enter');
		await expect(liens.nth(4)).toHaveAttribute('aria-current', 'true');
		// L'Amicale gère du matériel (jeu fictif) : sa casquette ne montre que ses réservations à valider, sans la liste des membres.
		await expect(page.getByRole('heading', { level: 2, name: 'À décider' }).first()).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Membres' })).toHaveCount(0);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
	});

	test('un seul rôle : pas de rangée de casquettes', async ({ browser, page }) => {
		const gestion = await (await browser.newContext({ storageState: ETAT_SUPER })).newPage();
		const agent = await nouvelAgent(gestion);
		await gestion.context().close();

		await connecter(page, agent.email);
		await expect(page.getByRole('navigation', { name: 'Casquettes' })).toHaveCount(0);
	});
});

test('thème sombre choisi : la page arrive déjà en sombre', async ({ request }) => {
	const reponse = await request.get('/connexion', { headers: { cookie: 'theme=sombre' } });
	expect(await reponse.text()).toMatch(/<html[^>]*data-theme="sombre"/);
});

test('« Se déconnecter » depuis « Moi » ferme la session', async ({ page }) => {
	// Personne fictive à part : les sessions gardées pour les autres tests restent ouvertes.
	await connecter(page, 'david.leroy@exemple.fr');
	await page.getByRole('link', { name: 'Moi', exact: true }).click();
	await page.getByRole('button', { name: 'Se déconnecter' }).click();
	await expect(page).toHaveURL(/\/connexion$/);
	await page.goto('/');
	await expect(page).toHaveURL(/\/connexion$/);
});

test.describe('connecté, au clavier', () => {
	test.use({ storageState: ETAT_CONNECTE });

	test('premier Tab : « Aller au contenu », qui mène au contenu', async ({ page }) => {
		await page.goto('/');
		await page.keyboard.press('Tab');
		await expect(page.locator(':focus')).toHaveText('Aller au contenu');
		await page.keyboard.press('Enter');
		await expect(page.locator('main#contenu')).toBeFocused();
	});

	test('cinq appuis sur Gyro (Entrée) : « pin-pon ! »', async ({ page }) => {
		await page.goto('/');
		const gyro = page.getByRole('button', { name: 'Faire réagir Gyro' });
		// Tant que la page n'est pas prête, les appuis ne comptent pas : on recommence.
		await expect(async () => {
			await gyro.focus();
			for (let i = 0; i < 5; i++) await page.keyboard.press('Enter');
			await expect(page.getByText('pin-pon !')).toBeVisible({ timeout: 1000 });
		}).toPass({ timeout: 20_000 });
	});
});

test.describe('réduire les animations', () => {
	test.use({ storageState: ETAT_CONNECTE, reducedMotion: 'reduce' });

	test('niveau vivant : aucune animation sur l’accueil', async ({ page, context }) => {
		await context.addCookies([{ name: 'niveau', value: 'vivant', url: ADRESSE }]);
		await page.goto('/');
		await expect(page.getByRole('button', { name: 'Faire réagir Gyro' })).toBeVisible();
		expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
	});
});

test.describe('mouvement limité (RGAA 13.8)', () => {
	const animations = (page: Page) => page.evaluate(() => document.getAnimations().length);

	test('connexion, niveau vivant : Gyro bouge 5 s puis s’immobilise', async ({ page, context }) => {
		await context.addCookies([{ name: 'niveau', value: 'vivant', url: ADRESSE }]);
		await page.clock.install();
		await page.goto('/connexion');
		await expect.poll(() => animations(page)).toBeGreaterThan(0);
		// Le minuteur n'existe qu'une fois la page hydratée : on avance l'horloge jusqu'à l'arrêt.
		await expect(async () => {
			await page.clock.runFor(5_500);
			expect(await animations(page)).toBe(0);
		}).toPass({ timeout: 15_000 });
	});

	test.describe('accueil', () => {
		test.use({ storageState: ETAT_CONNECTE });

		test.beforeEach(async ({ page, context }) => {
			await context.addCookies([{ name: 'niveau', value: 'vivant', url: ADRESSE }]);
			await page.clock.install();
			await page.goto('/');
			await expect(page.locator('.accueil[data-pret]')).toBeAttached();
		});

		test('10 s de mouvement, un appui relance, un appui arrête', async ({ page }) => {
			const gyro = page.getByRole('button', { name: 'Faire réagir Gyro' });
			expect(await animations(page)).toBeGreaterThan(0);
			await page.clock.runFor(10_500);
			expect(await animations(page)).toBe(0);

			await gyro.click();
			expect(await animations(page)).toBeGreaterThan(0);
			await gyro.click();
			expect(await animations(page)).toBe(0);

			await gyro.click();
			expect(await animations(page)).toBeGreaterThan(0);
			await page.clock.runFor(10_500);
			expect(await animations(page)).toBe(0);
		});

		test('cinq appuis en 2 s : « pin-pon ! », animé', async ({ page }) => {
			await page.getByRole('button', { name: 'Faire réagir Gyro' }).focus();
			for (let i = 0; i < 5; i++) await page.keyboard.press('Enter');
			await expect(page.getByText('pin-pon !')).toBeVisible();
			expect(await animations(page)).toBeGreaterThan(0);
		});
	});
});

test('se connecter par le code du courriel : l’écran du code sans violation, puis l’accueil', async ({ browser, page }) => {
	const gestion = await pageSuper(browser);
	const { email } = await nouvelAgent(gestion);
	await gestion.context().close();
	await connecter(page, email, { parCode: true, avantCode: (p) => sansViolation(p) });
});
