import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ETAT_CONNECTE } from './serveur.ts';

// Un sondage à plusieurs réponses : les réponses tapées restent quand on en ajoute, on coche puis « Voter », on change d'avis.
test.use({ storageState: ETAT_CONNECTE });

async function sansViolation(page: Page) {
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

test('créer, voter à plusieurs réponses, changer son vote', async ({ page }, info) => {
	test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
	// Une publication à soi, retirée à la fin : le test se rejoue.
	const texte = `Dates ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	await page.goto('/echanges/publier?mur=vie');
	const formulaire = page.locator('form[action="?/publier"]');
	// Prêt : avec JavaScript, les champs d'événement se cachent.
	await expect(formulaire.getByRole('group', { name: 'Pour un événement' })).toBeHidden();
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	await formulaire.locator('summary', { hasText: 'Sondage' }).click();
	await formulaire.getByLabel('Question', { exact: true }).fill('Quelles dates ?');
	await formulaire.getByLabel('Réponse 1', { exact: true }).fill('Vendredi');
	await formulaire.getByLabel('Réponse 2', { exact: true }).fill('Samedi');
	await formulaire.getByRole('button', { name: '+ Ajouter une réponse' }).click();
	// Les réponses déjà tapées restent.
	await expect(formulaire.getByLabel('Réponse 1', { exact: true })).toHaveValue('Vendredi');
	await expect(formulaire.getByLabel('Réponse 2', { exact: true })).toHaveValue('Samedi');
	await formulaire.getByLabel('Réponse 3', { exact: true }).fill('Dimanche');
	await formulaire.getByLabel('Plusieurs réponses possibles').check();
	await formulaire.getByLabel('Noms visibles par l’auteur et les modérateurs').check();
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/vie#publication-\d+$/);
	const id = /#publication-(\d+)$/.exec(page.url())![1]!;
	await page.goto(`/echanges/vie/${id}`);

	// Nominatif : dit avant le vote.
	await expect(page.getByText('L’auteur et les modérateurs voient qui a choisi quoi.')).toBeVisible();
	const choix = page.getByRole('group', { name: 'Quelles dates ?' });
	await expect(choix).toHaveAccessibleDescription('Plusieurs réponses possibles. L’auteur et les modérateurs voient qui a choisi quoi.');
	await choix.getByRole('checkbox', { name: 'Vendredi' }).check();
	await choix.getByRole('checkbox', { name: 'Dimanche' }).check();
	await sansViolation(page);
	await page.getByRole('button', { name: /^Voter/ }).click();
	await expect(page.getByText('Vendredi : 1 voix, 100 % (votre choix)')).toBeVisible();
	await expect(page.getByText('Samedi : 0 voix, 0 %', { exact: true })).toBeVisible();
	await expect(page.getByText('1 votant', { exact: true })).toBeVisible();
	// Le suivi de l'auteur : qui a choisi quoi.
	const suivi = page.locator('section#suivi');
	await expect(suivi.getByRole('heading', { name: /^Sondage/ })).toBeVisible();
	await expect(suivi.getByText('Vendredi (1)', { exact: true })).toBeVisible();
	await expect(suivi.getByText('Samedi (0)', { exact: true })).toBeVisible();
	await sansViolation(page);

	// Changer d'avis : mes cases sont cochées ; deux votes de suite restent justes.
	await page.locator('summary', { hasText: 'Changer mon vote' }).click();
	const changer = page.getByRole('group', { name: 'Quelles dates ?' });
	await expect(changer.getByRole('checkbox', { name: 'Vendredi' })).toBeChecked();
	await changer.getByRole('checkbox', { name: 'Dimanche' }).uncheck();
	await changer.getByRole('checkbox', { name: 'Samedi' }).check();
	await page.getByRole('button', { name: /^Voter/ }).click();
	await expect(page.getByText('Samedi : 1 voix, 100 % (votre choix)')).toBeVisible();
	await expect(page.getByText('Dimanche : 0 voix, 0 %', { exact: true })).toBeVisible();
	await expect(changer.getByRole('checkbox', { name: 'Vendredi' })).toBeChecked();
	await expect(changer.getByRole('checkbox', { name: 'Samedi' })).toBeChecked();
	await expect(changer.getByRole('checkbox', { name: 'Dimanche' })).not.toBeChecked();

	// Ménage : la publication et ses votes partent.
	const gerer = page.locator('section#gerer-publication');
	await gerer.locator('summary', { hasText: 'Supprimer la publication' }).click();
	await gerer.getByLabel('Je confirme', { exact: true }).check();
	await gerer.getByRole('button', { name: 'Supprimer la publication', exact: true }).click();
	await page.waitForURL(/\/echanges\/vie(\?supprimee)?$/);
});
