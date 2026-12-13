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
function lire(sql: string): Record<string, unknown>[] {
	const sortie = wrangler(sql, true);
	const lots = JSON.parse(sortie.slice(sortie.indexOf('['))) as { results: Record<string, unknown>[] }[];
	return lots.at(-1)!.results;
}

async function sansViolation(page: Page) {
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(violations.map((v) => ({ regle: v.id, ou: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
}

// Les jours de relève dans six à neuf semaines (« AAAA-MM-JJ »), à l'heure de Paris : loin des semaines des autres tests de remplacement.
function relevesAVenir(): string[] {
	const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
	const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
	const jour = Date.parse(`${paris}T00:00:00Z`);
	const ecart = ((new Date(jour).getUTCDay() + 6) % 7 - JOURS.indexOf(exemple.astreinte.debut.jour) + 7) % 7;
	return [42, 49, 56, 63].map((n) => new Date(jour + (n - ecart) * 86_400_000).toISOString().slice(0, 10));
}
const lendemain = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
// « Nuit du vendredi 1er janvier », comme l'appli.
const nuitDu = (d: string) => `Nuit du ${new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace(/ 1 /, ' 1er ')}`;

const ROLE = 'Renfort polyvalent (e2e)';
const JOKER = 'chloe.durand@exemple.fr';
// La semaine changée par le test est notée au journal : seule celle-là est retirée, même après un test interrompu.
const MARQUE = 'e2e_renfort_polyvalent';
const nettoyer = () =>
	executer(
		`DELETE FROM renfort_garde WHERE personne_id = (SELECT id FROM personne WHERE email = '${JOKER}') AND tranche IN (SELECT json_extract(details, '$.debut') || 'T18:00' FROM journal WHERE action = '${MARQUE}');
		DELETE FROM avis_armement WHERE titre = 'Renfort annoncé' AND url IN (SELECT '/remplacements?garde=' || json_extract(details, '$.debut') || 'T18:00' FROM journal WHERE action = '${MARQUE}');
		DELETE FROM garde_armement WHERE tranche IN (SELECT json_extract(details, '$.debut') || 'T18:00' FROM journal WHERE action = '${MARQUE}');
		DELETE FROM attribution WHERE responsabilite_id IN (SELECT id FROM responsabilite WHERE nom = '${ROLE}');
		DELETE FROM responsabilite_droit WHERE responsabilite_id IN (SELECT id FROM responsabilite WHERE nom = '${ROLE}');
		DELETE FROM responsabilite WHERE nom = '${ROLE}';
		DELETE FROM semaine_changee WHERE debut IN (SELECT json_extract(details, '$.debut') FROM journal WHERE action = '${MARQUE}');
		DELETE FROM journal WHERE action = '${MARQUE}';`
	);

// Chloé tient le rôle « Renfort polyvalent » le temps du test. L'équipe 1 est mise d'astreinte une semaine à venir, et sa nuit de relève
// est écrite non armée dans l'état gardé : Chloé la rejoint, sans accord. Tout est retiré après. Ne dépend pas de l'heure de passage.
test.describe.serial('renfort polyvalent', () => {
	let releve = '';
	test.beforeAll(({}, info) => {
		if (info.project.name !== 'telephone') return;
		nettoyer();
		const valeurs = relevesAVenir().map((d) => `('${d}')`).join(', ');
		const [premiere] = lire(
			`SELECT column1 AS d FROM (VALUES ${valeurs}) WHERE EXISTS (SELECT 1 FROM annee_planning a WHERE a.annee = cast(substr(column1, 1, 4) as integer) AND a.publiee_le IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM ete e WHERE e.publiee_le IS NOT NULL AND e.debut <= column1 AND e.fin >= column1) AND NOT EXISTS (SELECT 1 FROM fete_centre f WHERE f.debut < date(column1, '+1 day') || 'T06:00' AND f.fin > column1 || 'T18:00') AND NOT EXISTS (SELECT 1 FROM semaine_changee s WHERE s.debut = column1) ORDER BY column1 LIMIT 1;`
		);
		if (!premiere) throw new Error('Aucune relève utilisable dans six à neuf semaines');
		releve = String(premiere.d);
		executer(
			`INSERT INTO journal (quand, acteur, action, cible_type, details) VALUES (strftime('%Y-%m-%dT%H:%M', 'now'), 'e2e', '${MARQUE}', 'semaine_changee', json_object('debut', '${releve}'));
			INSERT INTO semaine_changee (debut, equipe_id) SELECT '${releve}', id FROM equipe WHERE nom = 'Équipe 1';
			INSERT INTO garde_armement (debut, fin, tranche, tranche_fin, equipe_id, arme, manque, candidats, calcule_le) SELECT '${releve}T18:00', '${lendemain(releve)}T06:00', '${releve}T18:00', '${lendemain(releve)}T06:00', id, 0, '["agent"]', '[]', strftime('%Y-%m-%dT%H:%M', 'now') FROM equipe WHERE nom = 'Équipe 1';
			INSERT INTO responsabilite (nom, nature, type_perimetre) VALUES ('${ROLE}', 'mission', 'centre');
			INSERT INTO responsabilite_droit (responsabilite_id, droit) SELECT id, 'RENFORT_POLYVALENT' FROM responsabilite WHERE nom = '${ROLE}';
			INSERT INTO attribution (personne_id, responsabilite_id, perimetre_type, perimetre_id, debut, saisie_par, saisie_le) SELECT p.id, r.id, 'centre', NULL, '2026-01-01', 'super:e2e', '2026-01-01' FROM personne p, responsabilite r WHERE p.email = '${JOKER}' AND r.nom = '${ROLE}';`
		);
	});
	test.afterAll(({}, info) => {
		if (info.project.name !== 'telephone') return;
		nettoyer();
	});

	test('rejoindre une garde d’une autre équipe, sans accord', async ({ page }, info) => {
		test.skip(info.project.name !== 'telephone', 'Un seul parcours, au téléphone.');
		test.setTimeout(180_000);
		await connecter(page, JOKER);
		await page.goto('/remplacements');
		await page.getByRole('link', { name: 'Rejoindre une garde', exact: true }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Rejoindre une garde', exact: true })).toBeVisible();
		const garde = page.getByRole('link', { name: new RegExp(nuitDu(releve)) });
		await expect(garde).toContainText('Il manque un agent');
		await sansViolation(page);

		await garde.click();
		await expect(page.getByRole('heading', { level: 2, name: 'Toute la garde', exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Quelques heures', exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Un créneau', exact: true })).toBeVisible();
		await sansViolation(page);
		await page.getByRole('button', { name: 'Rejoindre toute la garde', exact: true }).click();

		await expect(page).toHaveURL(/\/remplacements\?fait=rejoint$/);
		await expect(page.getByRole('status').filter({ hasText: 'Vous venez en renfort. Le chef de garde est prévenu.' })).toBeVisible();
		expect(lire(`SELECT etat, fin FROM renfort_garde WHERE personne_id = (SELECT id FROM personne WHERE email = '${JOKER}') AND debut = '${releve}T18:00';`)).toEqual([{ etat: 'confirme', fin: `${lendemain(releve)}T06:00` }]);

		// La liste le dit ; rejoindre de nouveau est refusé, avec la raison.
		await page.goto('/remplacements/rejoindre');
		await expect(page.getByRole('link', { name: new RegExp(nuitDu(releve)) })).toContainText('Vous y venez en renfort, de 18 h à 6 h');
		await page.getByRole('link', { name: new RegExp(nuitDu(releve)) }).click();
		await page.getByRole('button', { name: 'Rejoindre toute la garde', exact: true }).click();
		await expect(page.getByRole('alert').filter({ hasText: 'Vous venez déjà en renfort à ces heures.' })).toBeVisible();
		await sansViolation(page);
	});
});
