import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { connecter } from './connexion.ts';

async function sansViolation(page: Page) {
	await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

// David coche deux collègues pour sa première garde libre, quel que soit le jour : la demande ne va qu'à eux ; il l'ouvre à tous, puis l'annule
// (rien ne reste du test dans le jeu).
test('plusieurs collègues cochés : envoyée à eux seuls, « Ouvrir à tous » en vue', async ({ page }, info) => {
	test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
	test.setTimeout(120_000);
	await connecter(page, 'david.leroy@exemple.fr');
	await page.goto('/remplacements/demander?gardes');
	await page.getByRole('list', { name: 'Mes semaines d’astreinte' }).getByRole('link', { name: /\d+ jours? libres?/ }).first().click();
	await page.locator('input[name="p"]:not([disabled])').first().check();
	await page.getByRole('button', { name: 'Continuer' }).click();

	// « À qui ? » : « Tout le monde » d'office, puis deux cases ; le nombre coché est annoncé.
	await expect(page.getByText('Étape 2 sur 3')).toBeVisible();
	await expect(page.getByLabel(/Tout le monde/)).toBeChecked();
	const cases = page.locator('input[type="checkbox"][name="pour"]');
	expect(await cases.count()).toBeGreaterThanOrEqual(2);
	await cases.nth(0).check();
	await cases.nth(1).check();
	await expect(page.getByLabel(/Tout le monde/)).not.toBeChecked();
	await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'cochés' })).toHaveText('2 collègues cochés.');
	await sansViolation(page);
	await page.getByRole('button', { name: 'Continuer' }).click();

	await expect(page.getByText('Étape 3 sur 3')).toBeVisible();
	await expect(page.getByText(/^Vous demandez à 2 collègues de vous remplacer/)).toBeVisible();
	await page.getByRole('button', { name: 'Envoyer la demande' }).click();
	await expect(page.getByText('Demande envoyée.', { exact: false })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: 'Demandé à 2 collègues' })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: /Collègues choisis/ })).toBeVisible();
	await expect(page.getByText(/^Personne d’autre ne la voit\./)).toBeVisible();
	await sansViolation(page);

	await page.getByRole('button', { name: /^Ouvrir à tous/ }).click();
	await expect(page.getByRole('status')).toContainText('Demande ouverte à tous les disponibles.');
	await expect(page.getByRole('heading', { level: 2, name: 'Ouverte à tous les disponibles' })).toBeVisible();
	await page.getByRole('button', { name: /^Annuler la demande/ }).click();
	await expect(page.getByText('Annulée', { exact: true })).toBeVisible();
});
