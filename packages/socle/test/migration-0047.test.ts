import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');

describe('migration 0047 : collègues choisis', () => {
	it('ne fait qu’ajouter une colonne vide, sans toucher aux demandes', () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON');
		for (const f of migrations.filter((f) => f < '0047_')) for (const i of instructions(f)) sqlite.exec(i);
		sqlite.exec(`
			INSERT INTO profil (nom, type_personne) VALUES ('Agent', 'agent');
			INSERT INTO personne (email, prenom, nom, profil_id) VALUES ('a@b.fr', 'Alice', 'Test', 1);
			INSERT INTO demande_remplacement (genre, demandeur_id, periodes, debut, etat, cree_le) VALUES ('remplacement', 1, '[{"debut":"2026-12-08T19:00","fin":"2026-12-09T07:00"}]', '2026-12-08T19:00', 'attente', '2026-12-01T10:00');
		`);
		const migration = migrations.find((f) => f.startsWith('0047_'))!;
		const lignes = instructions(migration).filter((i) => i.trim() !== '');
		expect(lignes.map((i) => i.trim())).toEqual(['ALTER TABLE `demande_remplacement` ADD `choisis` text;']);
		for (const i of lignes) sqlite.exec(i);
		expect(sqlite.prepare('SELECT id, etat, choisis FROM demande_remplacement').all()).toEqual([{ id: 1, etat: 'attente', choisis: null }]);
	});
});
