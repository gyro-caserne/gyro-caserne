import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { ETAT_CONNECTE } from './serveur.ts';

// Un PDF joint à une publication : pdf.js (chargé au choix du fichier) en fait l'aperçu, la carte l'ouvre.
test.use({ storageState: ETAT_CONNECTE });

const NOTE = fileURLToPath(new URL('./fichiers/note-de-service.pdf', import.meta.url));

async function ouvrirPublier(page: import('@playwright/test').Page) {
	await page.goto('/echanges/vie');
	await page.getByRole('link', { name: /^Publier dans / }).click();
	const formulaire = page.locator('form[action="?/publier"]');
	// Avec JavaScript, les champs d'événement se cachent : la page est prête.
	await expect(formulaire.getByRole('group', { name: 'Pour un événement' })).toBeHidden();
	return formulaire;
}

test('publier un PDF : carte avec aperçu, nom, pages et poids ; un appui l’ouvre', async ({ page }) => {
	const texte = `Note du mois ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	const formulaire = await ouvrirPublier(page);
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	await formulaire.getByLabel('Photos ou PDF').setInputFiles(NOTE);
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/[^/]+#publication-\d+$/);

	const carte = page.locator('article').filter({ hasText: texte }).locator('a.carte-pdf');
	// Le navigateur peut ajouter une espace entre deux blocs de la carte (nom, détails) : sans effet à l'écoute.
	await expect(carte).toHaveAccessibleName(/^note-de-service ?, 1 page, 1 Ko ?, PDF, dans un nouvel onglet$/);
	await expect(carte).toHaveAttribute('target', '_blank');
	// L'aperçu de la page 1, fait dans le navigateur par pdf.js (son worker servi par l'appli).
	const apercu = carte.locator('img');
	await expect(apercu).toBeVisible();
	await expect.poll(() => apercu.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

	const reponse = await page.request.get((await carte.getAttribute('href'))!);
	expect(reponse.status()).toBe(200);
	expect(reponse.headers()['content-type']).toBe('application/pdf');
	expect(reponse.headers()['content-disposition']).toContain('inline; filename="note-de-service.pdf"');
	expect((await reponse.body()).subarray(0, 5).toString()).toBe('%PDF-');

	const { violations } = await new AxeBuilder({ page }).include('article.publication').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations).toEqual([]);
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
