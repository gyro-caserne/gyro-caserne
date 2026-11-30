import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connecter } from './connexion.ts';

const appli = fileURLToPath(new URL('..', import.meta.url));
const centre = fileURLToPath(new URL('../../../centres/exemple/', import.meta.url));

function executer(sql: string) {
	try {
		execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'BASE', '--local', '--config', `${centre}wrangler.jsonc`, '--persist-to', `${centre}.wrangler/state`, '--command', sql], { cwd: appli, stdio: 'pipe' });
	} catch (e) {
		const { status, stdout, stderr } = e as { status: number | null; stdout?: Buffer; stderr?: Buffer };
		throw new Error(`Wrangler d1 execute, statut ${status} :\n${String(stdout ?? '')}\n${String(stderr ?? '')}`);
	}
}

async function sansViolation(page: Page) {
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

// Un morceau de garde non armé, écrit tel quel dans l'état stocké : après-demain, de 3 h 17 à 5 h 17 au téléphone, de 3 h 19 à 5 h 19
// à l'ordinateur (des minutes qu'aucune vraie tranche n'a, pour qu'un recalcul ne l'efface pas). Une minute et une marque à part par
// projet, qui partagent la base : le nettoyage de l'un ne touche pas l'autre. Chloé (téléphone) et Bruno (ordinateur) peuvent venir. Le calcul ne le connaît pas : « Je peux venir »
// est refusé, et le refus se lit sur la carte. Ne dépend pas de l'heure de passage.
const jour = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const minute = (projet: string) => (projet === 'telephone' ? '17' : '19');
const morceau = (projet: string) => ({ debut: `${jour}T03:${minute(projet)}`, fin: `${jour}T05:${minute(projet)}` });
// La marque de mise en service posée par ce projet (son acteur le dit) : effacée après, et seulement elle.
const acteur = (projet: string) => `e2e-${projet}`;
const nettoyer = (projet: string) =>
	executer(`DELETE FROM renfort_garde WHERE debut = '${morceau(projet).debut}'; DELETE FROM garde_armement WHERE debut = '${morceau(projet).debut}'; DELETE FROM journal WHERE action = 'armement_en_service' AND acteur = '${acteur(projet)}';`);

test.describe.serial('armement des gardes', () => {
	test.beforeAll(({}, info) => {
		const { debut, fin } = morceau(info.project.name);
		nettoyer(info.project.name);
		executer(
			`INSERT INTO garde_armement (debut, fin, tranche, tranche_fin, equipe_id, arme, manque, candidats, calcule_le) SELECT '${debut}', '${fin}', '${debut}', '${fin}', NULL, 0, '["ca1"]', (SELECT json_group_array(id) FROM personne WHERE email IN ('chloe.durand@exemple.fr', 'bruno.petit@exemple.fr')), '${jour}T00:00' WHERE NOT EXISTS (SELECT 1 FROM garde_armement WHERE debut = '${debut}');`
		);
		// Les cartes ne s'affichent qu'une fois l'armement en service : sans vraie marque, ce projet pose la sienne, effacée en afterAll.
		executer(`INSERT INTO journal (quand, acteur, action, cible_type, cible_id, details) SELECT '${jour}T00:00', '${acteur(info.project.name)}', 'armement_en_service', 'garde', NULL, '{}' WHERE NOT EXISTS (SELECT 1 FROM journal WHERE action = 'armement_en_service' AND acteur NOT LIKE 'e2e-%');`);
	});
	test.afterAll(({}, info) => nettoyer(info.project.name));

	test('la carte « Gardes à armer » sur l’accueil et dans Remplacements ; un geste refusé le dit sur la carte', async ({ page }, info) => {
		test.setTimeout(120_000);
		const heures = info.project.name === 'telephone' ? 'De 3 h 17 à 5 h 17' : 'De 3 h 19 à 5 h 19';
		await connecter(page, info.project.name === 'telephone' ? 'chloe.durand@exemple.fr' : 'bruno.petit@exemple.fr');
		await page.goto('/');
		const carte = page.getByRole('region', { name: /^Gardes à armer/ });
		await expect(carte).toBeVisible();
		await expect(carte.getByText(`${heures}, il manque un CA 1 agrès`, { exact: true })).toBeVisible();
		await sansViolation(page);
		await carte.getByRole('listitem').filter({ hasText: heures }).getByRole('button', { name: 'Je peux venir', exact: true }).click();
		// L'accueil l'annonce aussi aux lecteurs d'écran, plus haut : la carte est la dernière.
		await expect(page.getByRole('alert').filter({ hasText: 'Garde introuvable ou passée.' }).last()).toBeVisible();
		await page.goto('/remplacements');
		await expect(page.getByRole('region', { name: /^Gardes à armer/ }).getByText(`${heures}, il manque un CA 1 agrès`, { exact: true })).toBeVisible();
		await sansViolation(page);
	});
});
