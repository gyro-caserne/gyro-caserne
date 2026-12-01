import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connecter } from './connexion.ts';

const appli = fileURLToPath(new URL('..', import.meta.url));
const centre = fileURLToPath(new URL('../../../centres/exemple/', import.meta.url));
const EMAIL = 'suivi.activites.e2e@exemple.fr';
const ROLE = 'Suivi des activités e2e';
const TEXTE = 'Manœuvre relance e2e';

function executer(sql: string, json = false): string {
	const options = ['exec', 'wrangler', 'd1', 'execute', 'BASE', '--local', '--config', `${centre}wrangler.jsonc`, '--persist-to', `${centre}.wrangler/state`, '--command', sql, ...(json ? ['--json'] : [])];
	return execFileSync('pnpm', options, { cwd: appli, stdio: 'pipe' }).toString();
}

// Les publications de ce test, et tout ce qui en dépend (réponses, relances, notifications), partent en cascade.
const nettoyer = () => executer(`DELETE FROM publication WHERE texte LIKE '${TEXTE}%';`);

// Une personne qui tient un rôle créé par le centre, avec le droit de suivre les activités du planning. La base est partagée entre
// téléphone et ordinateur : chacun a sa manœuvre, publiée par le planning dans 30 jours (le test ne dépend pas de l'heure).
test.describe('suivi des activités du planning et relance', () => {
	test.beforeAll(() => {
		nettoyer();
		executer(`INSERT INTO personne (email, prenom, nom, profil_id) SELECT '${EMAIL}', 'Suivi', 'Activites', (SELECT id FROM profil WHERE nom = 'Agent') WHERE NOT EXISTS (SELECT 1 FROM personne WHERE email = '${EMAIL}');
			INSERT INTO responsabilite (nom, nature, type_perimetre) SELECT '${ROLE}', 'mission', 'centre' WHERE NOT EXISTS (SELECT 1 FROM responsabilite WHERE nom = '${ROLE}');
			INSERT INTO responsabilite_droit (responsabilite_id, droit) SELECT id, 'SUIVRE_PLANNING' FROM responsabilite r WHERE nom = '${ROLE}' AND NOT EXISTS (SELECT 1 FROM responsabilite_droit d WHERE d.responsabilite_id = r.id AND d.droit = 'SUIVRE_PLANNING');
			INSERT INTO attribution (personne_id, responsabilite_id, perimetre_type, perimetre_id, debut, saisie_par, saisie_le)
				SELECT (SELECT id FROM personne WHERE email = '${EMAIL}'), (SELECT id FROM responsabilite WHERE nom = '${ROLE}'), 'centre', NULL, '2026-01-01', 'super:e2e', '2026-01-01'
				WHERE NOT EXISTS (SELECT 1 FROM attribution a JOIN responsabilite r ON r.id = a.responsabilite_id WHERE r.nom = '${ROLE}');`);
	});
	test.afterAll(nettoyer);

	test('le titulaire ouvre le suivi d’une manœuvre et relance ; la trace remplace le bouton', async ({ page }, info) => {
		const texte = `${TEXTE} (${info.project.name})`;
		executer(`DELETE FROM publication WHERE texte = '${texte}';
			INSERT INTO publication (mur, auteur, type, texte, cree_le, debut, fin, lieu, convoques)
				VALUES ('centre', 'planning', 'evenement', '${texte}', strftime('%Y-%m-%dT%H:%M', 'now'), strftime('%Y-%m-%dT08:30', 'now', '+30 days'), strftime('%Y-%m-%dT12:00', 'now', '+30 days'), 'Caserne', '"tous"');`);
		// Wrangler peut écrire avant le JSON : on lit à partir du premier crochet.
		const sortie = executer(`SELECT id FROM publication WHERE texte = '${texte}';`, true);
		const lu = JSON.parse(sortie.slice(sortie.indexOf('['))) as { results: { id: number }[] }[];
		const id = lu[0]!.results[0]!.id;

		await connecter(page, EMAIL);
		await page.goto(`/echanges/centre/${id}`);
		const suivi = page.getByRole('region', { name: 'Suivi', exact: true });
		await expect(suivi.getByText(/^Sans réponse \(\d+\)$/)).toBeVisible();
		await suivi.getByRole('button', { name: /^Relancer les \d+ convoqués? sans réponse$/ }).click();
		await expect(page.getByRole('status').filter({ hasText: /^Relance envoyée à \d+ personnes?\.$/ })).toHaveCount(1);
		await expect(suivi.getByText('Relancé aujourd’hui par Suivi Activites', { exact: true })).toBeVisible();
		await expect(suivi.getByRole('button', { name: /^Relancer/ })).toHaveCount(0);

		// Une seule relance par jour : après rechargement, la trace reste, sans bouton.
		await page.reload();
		await expect(suivi.getByText('Relancé aujourd’hui par Suivi Activites', { exact: true })).toBeVisible();
		await expect(suivi.getByRole('button', { name: /^Relancer/ })).toHaveCount(0);
	});
});
