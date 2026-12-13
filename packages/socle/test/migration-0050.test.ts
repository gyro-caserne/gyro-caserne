import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');

describe('migration 0050 : demandes au chef', () => {
	it('ne fait qu’ajouter deux colonnes vides, sans toucher aux demandes ni à leurs avis', () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON');
		for (const f of migrations.filter((f) => f < '0050_')) for (const i of instructions(f)) sqlite.exec(i);
		sqlite.exec(`
			INSERT INTO profil (nom, type_personne) VALUES ('Agent', 'agent');
			INSERT INTO personne (email, prenom, nom, profil_id) VALUES ('a@b.fr', 'Alice', 'Test', 1);
			INSERT INTO demande_remplacement (genre, demandeur_id, periodes, debut, etat, cree_le) VALUES ('remplacement', 1, '[{"debut":"2026-12-08T19:00","fin":"2026-12-09T07:00"}]', '2026-12-08T19:00', 'attente', '2026-12-01T10:00');
			INSERT INTO destinataire_remplacement (demande_id, personne_id) VALUES (1, 1);
			INSERT INTO avis_remplacement (personne_id, demande_id, quoi, cree_le) VALUES (1, 1, 'recue', '2026-12-01T10:00');
		`);
		const avant = { lignes: sqlite.prepare('SELECT rowid, * FROM demande_remplacement').all(), index: sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY name").all() };
		const migration = migrations.find((f) => f.startsWith('0050_'))!;
		const lignes = instructions(migration).filter((i) => i.trim() !== '');
		expect(lignes.map((i) => i.trim())).toEqual(['ALTER TABLE `demande_remplacement` ADD `au_chef` text;', 'ALTER TABLE `demande_remplacement` ADD `raison` text;']);
		for (const i of lignes) sqlite.exec(i);
		expect(sqlite.prepare('SELECT rowid, * FROM demande_remplacement').all()).toEqual(avant.lignes.map((l) => ({ ...l, au_chef: null, raison: null })));
		expect(sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY name").all()).toEqual(avant.index);
		expect(sqlite.prepare('SELECT count(*) AS n FROM destinataire_remplacement').get()).toEqual({ n: 1 });
		expect(sqlite.prepare('SELECT count(*) AS n FROM avis_remplacement').get()).toEqual({ n: 1 });
		expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
		expect(sqlite.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
	});
});
