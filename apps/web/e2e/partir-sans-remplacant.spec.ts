import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connecter } from './connexion.ts';

const appli = fileURLToPath(new URL('..', import.meta.url));
const centre = fileURLToPath(new URL('../../../centres/exemple/', import.meta.url));
const executer = (sql: string) =>
	void execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'BASE', '--local', '--config', `${centre}wrangler.jsonc`, '--persist-to', `${centre}.wrangler/state`, '--command', sql], { cwd: appli, stdio: 'pipe' });

async function sansViolation(page: Page) {
	await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

// La précision des demandes du test : elles seules sont retirées, même après un test interrompu.
const PRECISION = 'Essai partir sans remplaçant';
const nettoyer = () =>
	executer(
		`DELETE FROM avis_remplacement WHERE demande_id IN (SELECT id FROM demande_remplacement WHERE mot = '${PRECISION}'); DELETE FROM demande_remplacement WHERE mot = '${PRECISION}';`
	);

// Alice (équipe 1) demande à partir sans remplaçant sur un de ses jours, avec un motif, puis annule ; la page des manœuvres s'ouvre.
test.describe.serial('partir sans remplaçant', () => {
	test.beforeAll(({}, info) => {
		if (info.project.name === 'telephone') nettoyer();
	});
	test.afterAll(({}, info) => {
		if (info.project.name === 'telephone') nettoyer();
	});

	test('une garde : le motif est demandé, un chef doit accepter, l’agent peut annuler', async ({ page }, info) => {
		test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
		test.setTimeout(120_000);
		await connecter(page, 'alice.martin@exemple.fr');
		await page.goto('/remplacements/demander');
		await page.getByRole('link', { name: /^Partir sans remplaçant/ }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Partir sans remplaçant' })).toBeVisible();
		await sansViolation(page);
		await page.getByRole('link', { name: /^Une ou plusieurs gardes/ }).click();
		await expect(page.getByText('Étape 1 sur 2')).toBeVisible();
		await page.getByRole('list', { name: 'Mes semaines d’astreinte' }).getByRole('link', { name: /\d+ jours? libres?/ }).first().click();
		await page.locator('input[name="p"]:not([disabled])').first().check();
		await page.getByRole('button', { name: 'Continuer' }).click();
		await expect(page.getByText('Étape 2 sur 2')).toBeVisible();
		await expect(page.getByText(/^Vous demandez à partir sans remplaçant/)).toBeVisible();
		await sansViolation(page);
		await page.getByLabel('Imprévu familial').check();
		await page.getByLabel('Précision (facultative)').fill(PRECISION);
		await page.getByRole('button', { name: 'Envoyer au chef' }).click();
		await expect(page.getByText('Demande envoyée. Vous serez prévenu de la réponse du chef.')).toBeVisible();
		await expect(page.getByRole('heading', { level: 1, name: 'Demande au chef' })).toBeVisible();
		await expect(page.getByText('Motif : Imprévu familial')).toBeVisible();
		await expect(page.getByText('Un chef doit répondre. Jusque-là, vous restez prévu.')).toBeVisible();
		await sansViolation(page);
		await page.getByRole('button', { name: /^Annuler la demande/ }).click();
		await expect(page.getByRole('status')).toContainText('Demande annulée');
	});

	test('les manœuvres : quitter les miennes, rejoindre les autres', async ({ page }, info) => {
		test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
		await connecter(page, 'alice.martin@exemple.fr');
		await page.goto('/remplacements/demander');
		await page.getByRole('link', { name: /^Quitter ou rejoindre une manœuvre/ }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Quitter ou rejoindre une manœuvre' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Mes manœuvres' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Les autres manœuvres' })).toBeVisible();
		await sansViolation(page);
	});
});
