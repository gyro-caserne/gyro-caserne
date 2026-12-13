import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations-photos/', import.meta.url);
const fichiers = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const jouer = (sqlite: DatabaseSync, liste: string[]) => {
	for (const f of liste) for (const instruction of readFileSync(new URL(f, dossier), 'utf8').split('--> statement-breakpoint')) sqlite.exec(instruction);
};
const colonnes = (sqlite: DatabaseSync, table: string) => (sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number }[]).map((c) => [c.name, c.type, c.notnull]);

describe('migrations de la base des photos', () => {
	it('créent la table photo : type contrôlé, octets, taille, date', () => {
		const sqlite = new DatabaseSync(':memory:');
		expect(fichiers.length).toBeGreaterThan(0);
		jouer(sqlite, fichiers);
		expect(colonnes(sqlite, 'photo').slice(0, 5)).toEqual([
			['id', 'INTEGER', 1],
			['type', 'TEXT', 1],
			['donnees', 'BLOB', 1],
			['taille', 'INTEGER', 1],
			['cree_le', 'TEXT', 1]
		]);
		sqlite.exec(`INSERT INTO photo (type, donnees, taille, cree_le) VALUES ('image/jpeg', x'ffd8ff', 3, '2026-10-29T10:00');`);
		expect(() => sqlite.exec(`INSERT INTO photo (type, donnees, taille, cree_le) VALUES ('image/png', x'89', 1, '2026-10-29T10:00');`)).toThrow();
		expect(sqlite.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get('photo')).toEqual({ seq: 1 });
	});

	// Les fichiers s'écrivent désormais en texte base64 (la liaison D1 convertit des octets en liste de nombres, trop coûteux) :
	// une colonne de plus, ajoutée sans toucher aux lignes déjà là.
	it('0002 : ajoute donnees_base64 (texte, facultatif) à photo et pdf, sans toucher aux octets déjà enregistrés', () => {
		const sqlite = new DatabaseSync(':memory:');
		const derniere = fichiers.findIndex((f) => f.startsWith('0002_'));
		expect(derniere).toBeGreaterThan(0);
		jouer(sqlite, fichiers.slice(0, derniere));
		sqlite.exec(`INSERT INTO photo (type, donnees, taille, cree_le) VALUES ('image/jpeg', x'ffd8ff01', 4, '2026-10-29T10:00');`);
		sqlite.exec(`INSERT INTO pdf (donnees, taille, cree_le) VALUES (x'255044462d', 5, '2026-12-01T10:00');`);
		jouer(sqlite, fichiers.slice(derniere));
		expect(colonnes(sqlite, 'photo')).toEqual([
			['id', 'INTEGER', 1],
			['type', 'TEXT', 1],
			['donnees', 'BLOB', 1],
			['taille', 'INTEGER', 1],
			['cree_le', 'TEXT', 1],
			['donnees_base64', 'TEXT', 0]
		]);
		expect(colonnes(sqlite, 'pdf')).toEqual([
			['id', 'INTEGER', 1],
			['donnees', 'BLOB', 1],
			['taille', 'INTEGER', 1],
			['cree_le', 'TEXT', 1],
			['donnees_base64', 'TEXT', 0]
		]);
		expect(sqlite.prepare(`SELECT id, hex(donnees) AS hex, taille, donnees_base64 FROM photo`).all()).toEqual([{ id: 1, hex: 'FFD8FF01', taille: 4, donnees_base64: null }]);
		expect(sqlite.prepare(`SELECT id, hex(donnees) AS hex, taille, donnees_base64 FROM pdf`).all()).toEqual([{ id: 1, hex: '255044462D', taille: 5, donnees_base64: null }]);
		// Une nouvelle ligne : octets vides, fichier en texte.
		sqlite.exec(`INSERT INTO photo (type, donnees, donnees_base64, taille, cree_le) VALUES ('image/jpeg', x'', '/9j/', 4, '2026-12-13T10:00');`);
		expect(sqlite.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get('photo')).toEqual({ seq: 2 });
		// Aucune table rebâtie : seuls des ALTER TABLE … ADD.
		for (const f of fichiers.slice(derniere)) expect(readFileSync(new URL(f, dossier), 'utf8')).not.toMatch(/CREATE TABLE|DROP TABLE|INSERT INTO|UPDATE|DELETE/i);
	});
});
