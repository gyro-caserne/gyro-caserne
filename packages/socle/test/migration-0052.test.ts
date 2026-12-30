import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');
const la0052 = migrations.find((f) => f.startsWith('0052_'))!;

// Comme D1 : clés étrangères actives, toute la migration dans une seule transaction (où `PRAGMA foreign_keys` ne fait rien).
function commeD1(sqlite: DatabaseSync, nom: string) {
	sqlite.exec('BEGIN');
	try {
		for (const i of instructions(nom)) sqlite.exec(i);
		sqlite.exec('COMMIT');
	} catch (e) {
		sqlite.exec('ROLLBACK');
		throw e;
	}
}

// Deux sondages et un message, trois votes (dont un trou dans les rowid), comme en préprod.
function baseAvant(): DatabaseSync {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	for (const f of migrations.filter((f) => f < '0052_')) for (const i of instructions(f)) sqlite.exec(i);
	sqlite.exec(`
		INSERT INTO personne (email, prenom, nom) VALUES ('julie@exemple.fr', 'Julie', 'Martin'), ('marc@exemple.fr', 'Marc', 'Petit');
		INSERT INTO publication (mur, auteur, type, texte, cree_le, sondage_question, sondage_reponses) VALUES
			('vie', 'personne:1', 'message', 'Pizza', '2026-12-01T10:00', 'Pizza ?', '["Oui","Non"]'),
			('vie', 'personne:1', 'message', 'Bonjour', '2026-12-01T10:00', NULL, NULL),
			('centre', 'planning', 'evenement', 'Manœuvre', '2026-12-01T10:00', 'Petit-déjeuner ?', '["Croissant","Rien pour moi"]');
		INSERT INTO vote_sondage (publication_id, personne_id, reponse) VALUES (1, 1, 0), (1, 2, 1), (3, 2, 0), (3, 1, 1);
		DELETE FROM vote_sondage WHERE publication_id = 3 AND personne_id = 2;
	`);
	return sqlite;
}

const lignes = (sqlite: DatabaseSync, sql: string) => sqlite.prepare(sql).all();

describe('migration 0052 : sondages à plusieurs réponses', () => {
	it('recopie chaque vote tel quel, rowid compris ; les sondages existants restent à une seule réponse', () => {
		const sqlite = baseAvant();
		const votes = lignes(sqlite, 'SELECT rowid, * FROM vote_sondage ORDER BY rowid');
		commeD1(sqlite, la0052);
		expect(lignes(sqlite, 'SELECT rowid, * FROM vote_sondage ORDER BY rowid')).toEqual(votes);
		expect(lignes(sqlite, 'SELECT id, sondage_plusieurs, sondage_seul FROM publication ORDER BY id')).toEqual([1, 2, 3].map((id) => ({ id, sondage_plusieurs: 0, sondage_seul: null })));
		expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
		expect(sqlite.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
		expect(sqlite.prepare(`SELECT name FROM sqlite_master WHERE name LIKE '__new_%'`).all()).toEqual([]);
	});

	it('plusieurs réponses par personne, jamais deux fois la même ; les votes partent avec leur publication', () => {
		const sqlite = baseAvant();
		commeD1(sqlite, la0052);
		const voter = (publication: number, personne: number, reponse: number) => sqlite.prepare('INSERT INTO vote_sondage (publication_id, personne_id, reponse) VALUES (?, ?, ?)').run(publication, personne, reponse);
		expect(() => voter(1, 1, 1)).not.toThrow();
		expect(() => voter(1, 1, 1)).toThrow(/UNIQUE|PRIMARY/);
		expect(() => voter(99, 1, 0)).toThrow(/FOREIGN KEY/);
		expect(() => voter(1, 99, 0)).toThrow(/FOREIGN KEY/);
		sqlite.exec('DELETE FROM publication WHERE id = 1');
		expect(lignes(sqlite, 'SELECT publication_id FROM vote_sondage')).toEqual([{ publication_id: 3 }]);
	});
});
