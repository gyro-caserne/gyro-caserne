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
	const id = /#publication-(\d+)$/.exec(page.url())![1]!;

	const carte = page.locator('article').filter({ hasText: texte });
	await expect(carte).toBeVisible();
	await expect(carte.getByText('Plus', { exact: true })).toHaveCount(0);
	await expect(carte.locator('form[action="?/supprimer"]')).toHaveCount(0);

	// « Gérer », toujours sur la carte de qui peut gérer, mène au bloc en bas de la page de la publication.
	await carte.getByRole('link', { name: /^Gérer la publication/ }).click();
	await page.waitForURL(new RegExp(`/echanges/vie/${id}#gerer-publication$`));
	const gerer = page.locator('section#gerer-publication');
	await expect(gerer.getByRole('heading', { name: 'Gérer la publication' })).toBeVisible();

	await gerer.locator('summary', { hasText: 'Modifier le texte' }).click();
	await gerer.getByLabel('Texte', { exact: true }).fill(`${texte} revu`);
	await gerer.getByRole('button', { name: 'Enregistrer', exact: true }).click();
	await expect(page.locator('article').getByText(`${texte} revu`, { exact: true })).toBeVisible();
	// Le retour du geste s'affiche près des boutons.
	await expect(gerer.getByText('Publication modifiée.', { exact: true })).toBeVisible();

	await gerer.locator('summary', { hasText: 'Supprimer la publication' }).click();
	const supprimer = gerer.getByRole('button', { name: 'Supprimer la publication', exact: true });
	await supprimer.click();
	await expect(gerer.getByText('Cochez « Je confirme » pour supprimer la publication.', { exact: true })).toBeVisible();
	await expect(gerer.getByLabel('Je confirme', { exact: true })).toBeFocused();
	await gerer.getByLabel('Je confirme', { exact: true }).check();
	await supprimer.click();
	// De retour sur le mur, qui le dit ; l'adresse perd ?supprimee ensuite.
	await expect(page.getByText('Publication supprimée.', { exact: true })).toBeVisible();
	await page.waitForURL(/\/echanges\/vie$/);
	await expect(page.locator('article').filter({ hasText: texte })).toHaveCount(0);
	// La page disparue a été remplacée dans l'historique : le retour n'y mène pas.
	await page.goBack();
	await page.waitForLoadState('networkidle');
	expect(page.url()).not.toContain(`/echanges/vie/${id}`);
});

test('un texte long se replie sur le mur, « Lire la suite » le déplie sur place ; entier sur la page de la publication', async ({ page }) => {
	const marque = `Long ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	const texte = [marque, ...Array.from({ length: 14 }, (_, i) => `Ligne ${i + 2} du message`)].join('\n');
	await page.goto('/echanges/vie');
	await page.getByRole('link', { name: /^Publier dans / }).click();
	const formulaire = page.locator('form[action="?/publier"]');
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/[^/]+#publication-\d+$/);
	const id = /#publication-(\d+)$/.exec(page.url())![1]!;

	const carte = page.locator(`#publication-${id}`);
	const suite = carte.getByRole('button', { name: 'Lire la suite', exact: true });
	await expect(suite).toHaveAttribute('aria-expanded', 'false');
	await expect(carte.locator(`#texte-${id}`)).toHaveClass(/\breplie\b/);
	await suite.click();
	await expect(carte.locator(`#texte-${id}`)).not.toHaveClass(/\breplie\b/);
	await expect(carte.getByRole('button', { name: 'Réduire le texte', exact: true })).toHaveAttribute('aria-expanded', 'true');

	await page.goto(`/echanges/vie/${id}`);
	await expect(page.getByRole('button', { name: 'Lire la suite', exact: true })).toHaveCount(0);
});
