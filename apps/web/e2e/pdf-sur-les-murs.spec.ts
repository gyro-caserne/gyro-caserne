import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { ETAT_CONNECTE } from './serveur.ts';

// Un PDF joint à une publication : pdf.js (chargé au choix du fichier) en fait l'aperçu ; la carte l'ouvre dans la visionneuse,
// sans quitter la page (l'appli installée sur iPhone n'a pas de retour).
test.use({ storageState: ETAT_CONNECTE });

const NOTE = fileURLToPath(new URL('./fichiers/note-de-service.pdf', import.meta.url));
const CONSIGNES = fileURLToPath(new URL('./fichiers/consignes-3-pages.pdf', import.meta.url));

async function ouvrirPublier(page: import('@playwright/test').Page) {
	await page.goto('/echanges/vie');
	await page.getByRole('link', { name: /^Publier dans / }).click();
	const formulaire = page.locator('form[action="?/publier"]');
	// Avec JavaScript, les champs d'événement se cachent : la page est prête.
	await expect(formulaire.getByRole('group', { name: 'Pour un événement' })).toBeHidden();
	return formulaire;
}

// Publie un PDF sur Vie du centre et rend sa carte, sur le mur.
async function publierPdf(page: import('@playwright/test').Page, texte: string, pdf: string) {
	const formulaire = await ouvrirPublier(page);
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	await formulaire.getByLabel('Photos ou PDF').setInputFiles(pdf);
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/[^/]+#publication-\d+$/);
	return page.locator('article').filter({ hasText: texte }).locator('a.carte-pdf');
}

test('publier un PDF : carte avec aperçu, nom, pages et poids ; un appui l’ouvre dans la visionneuse, « Télécharger » le donne, « Fermer » ramène au mur', async ({ page }) => {
	const texte = `Note du mois ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	const carte = await publierPdf(page, texte, NOTE);
	// Le navigateur peut ajouter une espace entre deux blocs de la carte (nom, détails) : sans effet à l'écoute.
	await expect(carte).toHaveAccessibleName(/^note-de-service ?, 1 page, 1 Ko ?, PDF$/);
	// Sans JavaScript, le lien ouvre toujours le fichier, dans un nouvel onglet.
	await expect(carte).toHaveAttribute('target', '_blank');
	// L'aperçu de la page 1, fait dans le navigateur par pdf.js (son worker servi par l'appli).
	const apercu = carte.locator('img');
	await expect(apercu).toBeVisible();
	await expect.poll(() => apercu.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

	const href = (await carte.getAttribute('href'))!;
	const reponse = await page.request.get(href);
	expect(reponse.status()).toBe(200);
	expect(reponse.headers()['content-type']).toBe('application/pdf');
	expect(reponse.headers()['content-disposition']).toContain('inline; filename="note-de-service.pdf"');
	expect((await reponse.body()).subarray(0, 5).toString()).toBe('%PDF-');
	const fichier = await page.request.get(`${href}?telecharger=1`);
	expect(fichier.headers()['content-disposition']).toContain('attachment; filename="note-de-service.pdf"');

	const { violations } = await new AxeBuilder({ page }).include('article.publication').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations).toEqual([]);

	// Un appui : la visionneuse, sur la même adresse ; la page dessinée par pdf.js.
	const adresse = page.url();
	await carte.click();
	const ouverte = page.locator('dialog.visionneuse[open]');
	await expect(ouverte).toBeVisible();
	await expect(ouverte).toHaveAccessibleName('note-de-service, PDF');
	expect(page.url()).toBe(adresse);
	await expect(ouverte.locator('.galerie-position')).toHaveText('Page 1 sur 1');
	const vue = ouverte.locator('li.galerie-photo:not([inert]) img');
	await expect(vue).toHaveAttribute('alt', 'Page 1 sur 1');
	await expect.poll(() => vue.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
	await expect(ouverte.getByRole('status')).toHaveText('');
	await expect(ouverte.getByRole('button', { name: 'Fermer' })).toBeFocused();

	// « Télécharger » : le fichier d'origine, sans fermer la visionneuse.
	const telecharger = ouverte.getByRole('link', { name: 'Télécharger le PDF' });
	await expect(telecharger).toHaveAttribute('href', `${href}?telecharger=1`);
	await expect(telecharger).toHaveAttribute('download', 'note-de-service.pdf');
	const [telechargement] = await Promise.all([page.waitForEvent('download'), telecharger.click()]);
	expect(telechargement.suggestedFilename()).toBe('note-de-service.pdf');
	await expect(ouverte).toBeVisible();

	const resultat = await new AxeBuilder({ page }).include('dialog.visionneuse').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(resultat.violations).toEqual([]);

	// « Fermer » ramène au mur, à la même adresse, le focus sur la carte.
	await ouverte.getByRole('button', { name: 'Fermer' }).click();
	await expect(ouverte).toHaveCount(0);
	await page.waitForTimeout(500);
	expect(page.url()).toBe(adresse);
	await expect(carte).toBeFocused();
});

test('un PDF de plusieurs pages : « 1 sur 3 », touches et flèches d’une page à l’autre, Échap ramène au mur', async ({ page }) => {
	const texte = `Consignes ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	const carte = await publierPdf(page, texte, CONSIGNES);
	await expect(carte).toHaveAccessibleName(/^consignes-3-pages ?, 3 pages, 1 Ko ?, PDF$/);
	const adresse = page.url();
	await carte.click();
	const ouverte = page.locator('dialog.visionneuse[open]');
	const position = ouverte.locator('.galerie-position');
	const vue = ouverte.locator('li.galerie-photo:not([inert]) img');
	await expect(position).toHaveText('Page 1 sur 3');
	await expect(vue).toHaveAttribute('alt', 'Page 1 sur 3');

	await page.keyboard.press('ArrowRight');
	await expect(position).toHaveText('Page 2 sur 3');
	await expect(vue).toHaveAttribute('alt', 'Page 2 sur 3');
	await expect.poll(() => vue.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
	await ouverte.getByRole('button', { name: 'Page suivante' }).click();
	await expect(position).toHaveText('Page 3 sur 3');
	await expect(ouverte.getByRole('button', { name: 'Page suivante' })).toHaveAttribute('aria-disabled', 'true');
	await ouverte.getByRole('button', { name: 'Page précédente' }).click();
	await expect(position).toHaveText('Page 2 sur 3');

	// Le retour du téléphone ferme, sans quitter la page.
	await page.goBack();
	await expect(ouverte).toHaveCount(0);
	await page.waitForTimeout(500);
	expect(page.url()).toBe(adresse);

	// Au clavier : Entrée ouvre, Échap ferme, le focus revient à la carte.
	await carte.focus();
	await page.keyboard.press('Enter');
	await expect(position).toHaveText('Page 1 sur 3');
	await page.keyboard.press('Escape');
	await expect(ouverte).toHaveCount(0);
	await expect(carte).toBeFocused();

	// Fermée en plein chargement puis rouverte : la nouvelle visite se dessine, sans reste de la précédente.
	await carte.click();
	await page.keyboard.press('Escape');
	await expect(ouverte).toHaveCount(0);
	await carte.click();
	await expect(position).toHaveText('Page 1 sur 3');
	await expect.poll(() => vue.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
	await expect(ouverte.getByRole('status')).toHaveText('');
});

test('un PDF que pdf.js ne lit pas : la visionneuse le dit et propose « Télécharger »', async ({ page }) => {
	const texte = `Illisible ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	const carte = await publierPdf(page, texte, NOTE);
	// Le fichier lu par la visionneuse n'est pas un PDF (comme un PDF abîmé).
	await page.route('**/echanges/pdf/*', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: 'pas un PDF' }));
	await carte.click();
	const ouverte = page.locator('dialog.visionneuse[open]');
	await expect(ouverte.getByRole('status')).toHaveText('Ce PDF ne s’affiche pas ici. Pour le lire, appuyez sur Télécharger.');
	await expect(ouverte.getByRole('link', { name: 'Télécharger le PDF' })).toBeVisible();
	await expect(ouverte.locator('img')).toHaveCount(0);
	await expect(ouverte.locator('.galerie-position')).toHaveCount(0);
	await ouverte.getByRole('button', { name: 'Fermer' }).click();
	await expect(ouverte).toHaveCount(0);
	await expect(carte).toBeFocused();
});

test('un fichier Word est refusé avant l’envoi', async ({ page }) => {
	const formulaire = await ouvrirPublier(page);
	await formulaire.getByLabel('Votre message', { exact: true }).fill('Avec un Word');
	await formulaire.getByLabel('Photos ou PDF').setInputFiles({ name: 'note.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK') });
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await expect(formulaire.getByText('Enregistrez-le d’abord en PDF.')).toBeVisible();
	await expect(formulaire.getByLabel('Photos ou PDF')).toBeFocused();
	expect(page.url()).toMatch(/\/echanges\/publier/);
});
