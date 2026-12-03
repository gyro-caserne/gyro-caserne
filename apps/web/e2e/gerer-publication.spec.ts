import { expect, test } from '@playwright/test';
import { ETAT_CONNECTE } from './serveur.ts';

// Plus de « Plus » sur le mur : les gestes rares d'une publication sont en bas de sa page.
test.use({ storageState: ETAT_CONNECTE });

test('sur le mur, aucun « Plus » ; sur la page de la publication, « Gérer la publication » : modifier, puis supprimer après « Je confirme »', async ({ page }) => {
	const texte = `Gérer ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	await page.goto('/echanges/vie');
	await page.getByRole('link', { name: /^Publier dans / }).click();
	const formulaire = page.locator('form[action="?/publier"]');
	await expect(formulaire.getByRole('group', { name: 'Pour un événement' })).toBeHidden();
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/[^/]+#publication-\d+$/);
	const id = /#publication-(\d+)$/.exec(page.url())![1];

	const carte = page.locator('article').filter({ hasText: texte });
	await expect(carte).toBeVisible();
	await expect(carte.getByText('Plus', { exact: true })).toHaveCount(0);
	await expect(carte.locator('form[action="?/supprimer"]')).toHaveCount(0);

	await page.goto(`/echanges/vie/${id}`);
	const gerer = page.locator('section#gerer-publication');
	await expect(gerer.getByRole('heading', { name: 'Gérer la publication' })).toBeVisible();

	await gerer.locator('summary', { hasText: 'Modifier le texte' }).click();
	await gerer.getByLabel('Texte', { exact: true }).fill(`${texte} revu`);
	await gerer.getByRole('button', { name: 'Enregistrer', exact: true }).click();
	await expect(page.locator('article').getByText(`${texte} revu`, { exact: true })).toBeVisible();

	await gerer.locator('summary', { hasText: 'Supprimer la publication' }).click();
	const supprimer = gerer.getByRole('button', { name: 'Supprimer la publication', exact: true });
	await supprimer.click();
	await expect(gerer.getByText('Cochez « Je confirme » pour supprimer la publication.', { exact: true })).toBeVisible();
	await gerer.getByLabel('Je confirme', { exact: true }).check();
	await supprimer.click();
	await page.waitForURL(/\/echanges\/vie\?supprimee$/);
	await expect(page.getByText('Publication supprimée.', { exact: true })).toBeVisible();
	await expect(page.locator('article').filter({ hasText: texte })).toHaveCount(0);
});
