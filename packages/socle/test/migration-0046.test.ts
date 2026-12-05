import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');

describe('migration 0046 : mentions et photos des commentaires', () => {
	it('ne fait qu’ajouter deux colonnes et un index ; les lignes gardent leurs valeurs ; la photo d’un commentaire part avec lui', () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON');
		for (const f of migrations.filter((f) => f < '0046_')) for (const i of instructions(f)) sqlite.exec(i);
		sqlite.exec(`
			INSERT INTO profil (nom, type_personne) VALUES ('Agent', 'agent');
			INSERT INTO personne (email, prenom, nom, profil_id) VALUES ('a@b.fr', 'Alice', 'Test', 1);
			INSERT INTO publication (mur, auteur, type, texte, cree_le) VALUES ('centre', 'personne:1', 'message', 'Bonjour', '2026-12-05T10:00');
			INSERT INTO commentaire (publication_id, auteur, texte, cree_le) VALUES (1, 'personne:1', 'Vu', '2026-12-05T10:05');
			INSERT INTO photo_publication (publication_id, ordre, type, photo_id) VALUES (1, 0, 'image/jpeg', 7);
			INSERT INTO notification (personne_id, publication_id, cree_le) VALUES (1, 1, '2026-12-05T10:00');
		`);
		const migration = migrations.find((f) => f.startsWith('0046_'))!;
		for (const i of instructions(migration)) expect(i.trim()).toMatch(/^(ALTER TABLE `notification` ADD `mention` integer DEFAULT 0 NOT NULL;$|ALTER TABLE `photo_publication` ADD `commentaire_id` integer REFERENCES commentaire\(id\) ON DELETE cascade;$|CREATE INDEX `photo_publication_commentaire`)/);
		for (const i of instructions(migration)) sqlite.exec(i);
		expect(sqlite.prepare('SELECT id, mention FROM notification').all()).toEqual([{ id: 1, mention: 0 }]);
		expect(sqlite.prepare('SELECT id, photo_id, commentaire_id FROM photo_publication').all()).toEqual([{ id: 1, photo_id: 7, commentaire_id: null }]);
		sqlite.exec(`INSERT INTO photo_publication (publication_id, ordre, type, photo_id, commentaire_id) VALUES (1, 0, 'image/jpeg', 8, 1)`);
		sqlite.exec('DELETE FROM commentaire WHERE id = 1');
		expect(sqlite.prepare('SELECT photo_id FROM photo_publication').all()).toEqual([{ photo_id: 7 }]);
	});
});
