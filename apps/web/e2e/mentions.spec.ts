import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ETAT_CONNECTE } from './serveur.ts';

// Mentionner un collègue en commentaire : @ propose ceux qui voient le mur, au clavier ; la mention s'affiche « @Chloé Durand ».
test.use({ storageState: ETAT_CONNECTE });

async function sansViolation(page: Page) {
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

test('@ propose les collègues qui voient le mur ; flèches et Entrée choisissent ; la mention est mise en valeur', async ({ page }, info) => {
	test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
	// Une publication à soi, retirée à la fin : le test se rejoue.
	const texte = `Mentions ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	await page.goto('/echanges/publier?mur=vie');
	const formulaire = page.locator('form[action="?/publier"]');
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/vie#publication-\d+$/);
	const id = /#publication-(\d+)$/.exec(page.url())![1]!;
	await page.goto(`/echanges/vie/${id}`);

	const champ = page.getByLabel('Votre commentaire', { exact: true });
	await champ.pressSequentially('Merci @chlo');
	const liste = page.getByRole('listbox', { name: 'Personnes à mentionner' });
	await expect(liste.getByRole('option', { name: '@Chloé Durand' })).toBeVisible();
	await expect(liste.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
	await expect(champ).toHaveAttribute('aria-activedescendant', 'texte-commentaire-suggestion-0');
	await sansViolation(page);
	// Échap ferme la liste ; une lettre de plus la rouvre.
	await page.keyboard.press('Escape');
	await expect(liste).toBeHidden();
	await champ.pressSequentially('é');
	await expect(liste.getByRole('option', { name: '@Chloé Durand' })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(liste).toBeHidden();
	await expect(champ).toHaveValue('Merci @Chloé Durand ');
	await champ.pressSequentially('bien vu');
	await page.getByRole('button', { name: 'Commenter', exact: true }).click();

	const publie = page.locator('li[id^="commentaire-"]').filter({ hasText: 'bien vu' });
	await expect(publie.locator('.texte-mention')).toHaveText('@Chloé Durand');
	await expect(publie).toContainText('Merci @Chloé Durand bien vu');
	await sansViolation(page);

	// Ménage : la publication et son commentaire partent.
	const gerer = page.locator('section#gerer-publication');
	await gerer.locator('summary', { hasText: 'Supprimer la publication' }).click();
	await gerer.getByLabel('Je confirme', { exact: true }).check();
	await gerer.getByRole('button', { name: 'Supprimer la publication', exact: true }).click();
	await page.waitForURL(/\/echanges\/vie(\?supprimee)?$/);
});
