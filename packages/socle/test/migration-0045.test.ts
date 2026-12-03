import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');

describe('migration 0045 : remplacement partagé', () => {
	it('ne fait qu’ajouter trois colonnes vides et un index, sans toucher aux demandes', () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON');
		for (const f of migrations.filter((f) => f < '0045_')) for (const i of instructions(f)) sqlite.exec(i);
		sqlite.exec(`
			INSERT INTO profil (nom, type_personne) VALUES ('Agent', 'agent');
			INSERT INTO personne (email, prenom, nom, profil_id) VALUES ('a@b.fr', 'Alice', 'Test', 1);
			INSERT INTO demande_remplacement (genre, demandeur_id, periodes, debut, etat, cree_le) VALUES ('remplacement', 1, '[{"debut":"2026-12-08T19:00","fin":"2026-12-09T07:00"}]', '2026-12-08T19:00', 'attente', '2026-12-01T10:00');
		`);
		const migration = migrations.find((f) => f.startsWith('0045_'))!;
		for (const i of instructions(migration)) expect(i.trim()).toMatch(/^(ALTER TABLE `demande_remplacement` ADD `(origine_id|periodes_demandees)` |ALTER TABLE `avis_remplacement` ADD `periodes` text;$|CREATE INDEX `demande_remplacement_origine`)/);
		for (const i of instructions(migration)) sqlite.exec(i);
		expect(sqlite.prepare('SELECT id, etat, origine_id, periodes_demandees FROM demande_remplacement').all()).toEqual([{ id: 1, etat: 'attente', origine_id: null, periodes_demandees: null }]);
		// Une partie prise pointe vers sa demande d'origine.
		sqlite.exec(`INSERT INTO demande_remplacement (genre, demandeur_id, periodes, debut, etat, cree_le, origine_id) VALUES ('remplacement', 1, '[]', '2026-12-08T19:00', 'conclue', '2026-12-01T10:00', 1)`);
		expect(() => sqlite.exec(`INSERT INTO demande_remplacement (genre, demandeur_id, periodes, debut, etat, cree_le, origine_id) VALUES ('remplacement', 1, '[]', '2026-12-08T19:00', 'conclue', '2026-12-01T10:00', 99)`)).toThrow();
	});
});
