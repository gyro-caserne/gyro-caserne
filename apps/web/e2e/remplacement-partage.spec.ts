import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import exemple from '../../../centres/exemple/centre.ts';
import { connecter } from './connexion.ts';

const appli = fileURLToPath(new URL('..', import.meta.url));
const centre = fileURLToPath(new URL('../../../centres/exemple/', import.meta.url));

function wrangler(sql: string, json = false): string {
	try {
		return execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'BASE', '--local', '--config', `${centre}wrangler.jsonc`, '--persist-to', `${centre}.wrangler/state`, ...(json ? ['--json'] : []), '--command', sql], { cwd: appli, stdio: 'pipe' }).toString();
	} catch (e) {
		const { status, stdout, stderr } = e as { status: number | null; stdout?: Buffer; stderr?: Buffer };
		throw new Error(`Wrangler d1 execute, statut ${status} :\n${String(stdout ?? '')}\n${String(stderr ?? '')}`);
	}
}
const executer = (sql: string) => void wrangler(sql);
// Les lignes du dernier ordre SQL.
function lire(sql: string): Record<string, unknown>[] {
	const sortie = wrangler(sql, true);
	const lots = JSON.parse(sortie.slice(sortie.indexOf('['))) as { results: Record<string, unknown>[] }[];
	return lots.at(-1)!.results;
}

async function sansViolation(page: Page) {
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

// Des jours de relève dans six à neuf semaines (« AAAA-MM-JJ »), à l'heure de Paris : loin des semaines des autres tests de remplacement.
function relevesAVenir(): string[] {
	const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
	const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
	const jour = Date.parse(`${paris}T00:00:00Z`);
	const ecart = ((new Date(jour).getUTCDay() + 6) % 7 - JOURS.indexOf(exemple.astreinte.debut.jour) + 7) % 7;
	return [42, 49, 56, 63].map((n) => new Date(jour + (n - ecart) * 86_400_000).toISOString().slice(0, 10));
}

const MOT = 'Essai du partage';
// La semaine changée par le test est notée au journal : seule celle-là est retirée, même après un test interrompu.
const MARQUE = 'e2e_remplacement_partage';
const lesDemandes = `SELECT id FROM demande_remplacement WHERE mot = '${MOT}'`;
const nettoyer = () =>
	executer(
		`DELETE FROM avis_remplacement WHERE demande_id IN (${lesDemandes}); DELETE FROM destinataire_remplacement WHERE demande_id IN (${lesDemandes}); DELETE FROM demande_remplacement WHERE origine_id IN (${lesDemandes}); DELETE FROM demande_remplacement WHERE mot = '${MOT}'; DELETE FROM semaine_changee WHERE debut IN (SELECT json_extract(details, '$.debut') FROM journal WHERE action = '${MARQUE}'); DELETE FROM journal WHERE action = '${MARQUE}';`
	);

// Alice (équipe 1) demande à tous un créneau de 19 h à 23 h le soir de sa relève ; Chloé n'en prend qu'une partie, au clavier et aux champs.
// L'équipe 1 est mise d'astreinte cette semaine-là le temps du test (insertion rejouable), tout est retiré après.
test.describe.serial('remplacement partagé', () => {
	let releve = '';
	test.beforeAll(({}, info) => {
		if (info.project.name !== 'telephone') return;
		nettoyer();
		const valeurs = relevesAVenir().map((d) => `('${d}')`).join(', ');
		const [premiere] = lire(
			`SELECT column1 AS d FROM (VALUES ${valeurs}) WHERE EXISTS (SELECT 1 FROM annee_planning a WHERE a.annee = cast(substr(column1, 1, 4) as integer) AND a.publiee_le IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM ete e WHERE e.publiee_le IS NOT NULL AND e.debut <= column1 AND e.fin >= column1) AND NOT EXISTS (SELECT 1 FROM fete_centre f WHERE f.debut < column1 || 'T23:00' AND f.fin > column1 || 'T19:00') AND NOT EXISTS (SELECT 1 FROM semaine_changee s WHERE s.debut = column1 AND s.equipe_id <> (SELECT id FROM equipe WHERE nom = 'Équipe 1')) ORDER BY column1 LIMIT 1;`
		);
		if (!premiere) throw new Error('Aucune relève utilisable');
		releve = String(premiere.d);
		executer(
			`INSERT INTO journal (quand, acteur, action, cible_type, details) SELECT strftime('%Y-%m-%dT%H:%M', 'now'), 'e2e', '${MARQUE}', 'semaine_changee', json_object('debut', '${releve}') WHERE NOT EXISTS (SELECT 1 FROM semaine_changee WHERE debut = '${releve}'); INSERT INTO semaine_changee (debut, equipe_id) SELECT '${releve}', id FROM equipe WHERE nom = 'Équipe 1' AND NOT EXISTS (SELECT 1 FROM semaine_changee WHERE debut = '${releve}');`
		);
	});
	test.afterAll(({}, info) => {
		if (info.project.name !== 'telephone') return;
		nettoyer();
		// L'armement des gardes ne se recalcule que sur les 7 jours à venir : rien n'est écrit pour cette semaine-là. Par sûreté,
		// ce qu'un geste du test aurait écrit pour ce soir-là est retiré (le réveil le recalcule).
		if (releve) executer(`DELETE FROM alerte_garde WHERE tranche LIKE '${releve}%'; DELETE FROM garde_armement WHERE tranche LIKE '${releve}%'; DELETE FROM avis_armement WHERE url LIKE '%garde=${releve}%';`);
	});

	test('une collègue prend une partie ; la demande montre qui prend quoi et ce qui reste', async ({ page, browser }, info) => {
		test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
		test.setTimeout(180_000);
		await connecter(page, 'alice.martin@exemple.fr');
		await page.goto('/remplacements/creneau');
		await page.getByLabel('Début', { exact: true }).fill(`${releve}T19:00`);
		await page.getByLabel('Fin', { exact: true }).fill(`${releve}T23:00`);
		// Chaque « Continuer » attend l'étape suivante : sans cela, le second clic pouvait viser le bouton de l'étape « Quand ? »
		// encore affichée (serveur lent au premier test), et le parcours restait à « À qui ? ».
		await page.getByRole('button', { name: 'Continuer', exact: true }).click();
		await expect(page.getByRole('heading', { level: 2, name: 'À qui ?', exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Continuer', exact: true }).click();
		await expect(page.getByText(/^Vous demandez à être remplacé .*de 19 h à 23 h\.$/)).toBeVisible();
		await page.getByLabel(/^Un mot pour vos collègues/).fill(MOT);
		await page.getByRole('button', { name: 'Envoyer la demande', exact: true }).click();
		await expect(page.getByText('Demande envoyée.', { exact: false })).toBeVisible();

		const autre = await browser.newContext();
		const chloe = await autre.newPage();
		await connecter(chloe, 'chloe.durand@exemple.fr');
		await chloe.goto('/remplacements');
		await chloe.getByRole('article').filter({ hasText: MOT }).getByRole('link', { name: /^Une partie/ }).click();
		// Le choix s'ouvre juste sous les gestes ; « Une partie » le replie et le déplie sur place.
		await expect(chloe.locator('#partie')).toBeVisible();
		const unePartie = chloe.getByRole('button', { name: /^Une partie/ });
		await expect(unePartie).toHaveAttribute('aria-expanded', 'true');
		await unePartie.click();
		await expect(chloe.locator('#partie')).toBeHidden();
		await unePartie.click();
		await expect(chloe.locator('#partie')).toBeVisible();
		const debut = chloe.getByRole('slider', { name: 'Début' });
		await expect(debut).toHaveAttribute('aria-valuetext', '19 h');
		// Au clavier : un quart d'heure, puis retour ; les champs suivent.
		await debut.focus();
		await chloe.keyboard.press('ArrowRight');
		await expect(debut).toHaveAttribute('aria-valuetext', '19 h 15');
		await expect(chloe.getByRole('textbox', { name: 'Début', exact: true })).toHaveValue(`${releve}T19:15`);
		await chloe.keyboard.press('ArrowLeft');
		// Le raccourci, puis la fin à la minute.
		await chloe.getByRole('button', { name: 'Jusqu’à 21 h', exact: true }).click();
		await expect(chloe.getByRole('button', { name: 'Prendre de 19 h à 21 h', exact: true })).toBeVisible();
		await chloe.getByRole('textbox', { name: 'Fin', exact: true }).fill(`${releve}T21:30`);
		await sansViolation(chloe);
		await chloe.getByRole('button', { name: 'Prendre de 19 h à 21 h 30', exact: true }).click();
		await expect(chloe.getByRole('status')).toContainText('Partie prise.');
		await autre.close();

		await page.reload();
		await expect(page.getByText('Reste à pourvoir', { exact: true })).toBeVisible();
		await expect(page.getByText('de 21 h 30 à 23 h', { exact: true })).toBeVisible();
		await expect(page.getByText(/^Chloé Durand/).first()).toBeVisible();
		await sansViolation(page);
	});
});
