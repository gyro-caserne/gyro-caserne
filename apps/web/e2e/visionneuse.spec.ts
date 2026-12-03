import { expect, test, type Page } from '@playwright/test';
import { ETAT_CONNECTE } from './serveur.ts';

// La visionneuse : une photo s'ouvre en grand sans quitter la page, et toute fermeture y laisse
// (l'appli installée sur iPhone n'a pas de retour : reculer d'une page de trop en ferait sortir).
test.use({ storageState: ETAT_CONNECTE });

// Une photo fictive, dessinée dans la page (comme accessibilite.spec.ts).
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

// Publie des photos sur Vie du centre ; de retour sur le mur, la page est prête (arrivée sans rechargement).
async function publierPhoto(page: Page, texte: string, nombre = 1) {
	await page.goto('/echanges/vie');
	await page.getByRole('link', { name: /^Publier dans / }).click();
	const formulaire = page.locator('form[action="?/publier"]');
	// Avec JavaScript, les champs d'événement se cachent : la page est prête.
	await expect(formulaire.getByRole('group', { name: 'Pour un événement' })).toBeHidden();
	await formulaire.getByLabel('Votre message', { exact: true }).fill(texte);
	const buffer = await photoFictive(page);
	await formulaire.getByLabel('Photos').setInputFiles(Array.from({ length: nombre }, (_, i) => ({ name: `essai-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer })));
	await formulaire.getByRole('button', { name: /^Publier/ }).click();
	await page.waitForURL(/\/echanges\/[^/]+#publication-\d+$/);
}

test('une photo s’ouvre en grand sans quitter la page ; retour, Fermer, Échap, le fond, un double appui la ferment et laissent sur la page', async ({ page }) => {
	const texte = `Photo de la visionneuse ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	await publierPhoto(page, texte);
	const publication = page.locator('article').filter({ hasText: texte });
	await expect(publication).toBeVisible();
	const lien = publication.locator('a[data-visionneuse]');
	const alt = (await lien.locator('img').getAttribute('alt'))!;
	expect(alt).toMatch(/^Photo 1 sur 1, publiée par /);
	const adresse = page.url();
	const ouverte = page.locator('dialog.visionneuse[open]');
	const fermer = ouverte.getByRole('button', { name: 'Fermer' });

	const ouvrir = async () => {
		await lien.click();
		await expect(ouverte).toBeVisible();
		expect(page.url()).toBe(adresse);
		await expect(ouverte.locator('img')).toHaveAttribute('alt', alt);
		await expect(fermer).toBeFocused();
	};
	// Fermée, et toujours sur la page : la même adresse, fragment compris ; un recul de trop s'y verrait (laissé le temps d'arriver).
	const fermeeSurLaPage = async () => {
		await expect(ouverte).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(page.url()).toBe(adresse);
		await expect(publication).toBeVisible();
	};

	// Le retour du navigateur (le geste ou le bouton du téléphone).
	await ouvrir();
	await page.goBack();
	await fermeeSurLaPage();

	// Fermer, Échap, un appui hors de la photo : le focus revient au lien.
	for (const geste of [() => fermer.click(), () => page.keyboard.press('Escape'), () => ouverte.click({ position: { x: 20, y: 200 } })]) {
		await ouvrir();
		await geste();
		await fermeeSurLaPage();
		await expect(lien).toBeFocused();
	}

	// Un double appui sur Fermer ne recule qu'une fois. Les deux appuis partent d'un coup, la fenêtre encore ouverte :
	// un second clic à l'écran tomberait sinon sur la page, une fois la fenêtre fermée.
	await ouvrir();
	await fermer.evaluate((bouton) => {
		(bouton as HTMLButtonElement).click();
		(bouton as HTMLButtonElement).click();
	});
	await fermeeSurLaPage();

	// Rechargée photo ouverte, la page revient sans la visionneuse.
	await ouvrir();
	await page.reload();
	await page.waitForLoadState('networkidle');
	await expect(publication).toBeVisible();
	await expect(ouverte).toHaveCount(0);
});

test('les photos d’une publication s’enchaînent : glisser, flèches, touches, « 2 sur 3 » ; un seul pas d’historique ; glisser vers le bas ferme', async ({ page }) => {
	const texte = `Galerie ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	await publierPhoto(page, texte, 3);
	const publication = page.locator('article').filter({ hasText: texte });
	await expect(publication.locator('ul.mosaique-3 a[data-visionneuse]')).toHaveCount(3);
	const liens = publication.locator('a[data-visionneuse]');
	const adresse = page.url();
	const ouverte = page.locator('dialog.visionneuse[open]');
	const position = ouverte.locator('.galerie-position');
	const vue = ouverte.locator('li.galerie-photo:not([inert]) img');

	// Ouverte sur la photo touchée.
	await liens.nth(1).click();
	await expect(position).toHaveText('Photo 2 sur 3');
	await expect(vue).toHaveAttribute('alt', /^Photo 2 sur 3, publiée par /);

	// Touches gauche et droite ; au bout, rien de plus.
	await page.keyboard.press('ArrowRight');
	await expect(position).toHaveText('Photo 3 sur 3');
	await page.keyboard.press('ArrowRight');
	await expect(position).toHaveText('Photo 3 sur 3');
	await page.keyboard.press('ArrowLeft');
	await expect(position).toHaveText('Photo 2 sur 3');

	// Les flèches à l'écran, sur ordinateur.
	await ouverte.getByRole('button', { name: 'Photo précédente' }).click();
	await expect(position).toHaveText('Photo 1 sur 3');
	await expect(ouverte.getByRole('button', { name: 'Photo précédente' })).toHaveAttribute('aria-disabled', 'true');

	// Glisser vers la gauche : la suivante ; le glisser ne ferme pas.
	const boite = (await ouverte.boundingBox())!;
	const milieu = { x: boite.x + boite.width / 2, y: boite.y + boite.height / 2 };
	const glisser = async (dx: number, dy: number) => {
		await page.mouse.move(milieu.x, milieu.y);
		await page.mouse.down();
		await page.mouse.move(milieu.x + dx / 2, milieu.y + dy / 2, { steps: 5 });
		await page.mouse.move(milieu.x + dx, milieu.y + dy, { steps: 5 });
		await page.mouse.up();
	};
	await glisser(-200, 0);
	await expect(position).toHaveText('Photo 2 sur 3');
	await expect(ouverte).toBeVisible();
	expect(page.url()).toBe(adresse);

	// Un seul pas d'historique pour toute la visite : un retour ferme et laisse sur la page.
	await page.goBack();
	await expect(ouverte).toHaveCount(0);
	await page.waitForTimeout(500);
	expect(page.url()).toBe(adresse);
	await expect(publication).toBeVisible();

	// Glisser vers le bas ferme ; le focus revient à la photo regardée, sans contour au pointeur.
	await liens.nth(2).click();
	await expect(position).toHaveText('Photo 3 sur 3');
	await glisser(0, 250);
	await expect(ouverte).toHaveCount(0);
	await page.waitForTimeout(500);
	expect(page.url()).toBe(adresse);
	await expect(liens.nth(2)).toBeFocused();

	// Au clavier : Échap, puis le focus revient à la photo regardée.
	await liens.nth(0).focus();
	await page.keyboard.press('Enter');
	await expect(position).toHaveText('Photo 1 sur 3');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Escape');
	await expect(ouverte).toHaveCount(0);
	await expect(liens.nth(1)).toBeFocused();
});
