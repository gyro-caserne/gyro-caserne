import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');
const la0044 = migrations.find((f) => f.startsWith('0044_'))!;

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

function baseA0043(): DatabaseSync {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	for (const f of migrations.filter((f) => f < '0044_')) for (const i of instructions(f)) sqlite.exec(i);
	return sqlite;
}

// Des droits comme en préprod : deux profils, tous les périmètres, des rôles système et d'autres, verrouillés ou non, et un trou dans les rowid.
function remplir(sqlite: DatabaseSync) {
	sqlite.exec(`
		INSERT INTO profil (nom, type_personne) VALUES ('Agent', 'agent'), ('Réserve citoyenne', 'exterieur');
		INSERT INTO comite (nom, theme) VALUES ('Comité du centre', 'centre'), ('Amicale', 'amicale');
		INSERT INTO equipe (nom, couleur, ordre_rotation) VALUES ('Équipe 1', '#aa0000', 1);
		INSERT INTO responsabilite (nom, nature, type_perimetre, comite_attributeur_id, systeme, modele, icone) VALUES
			('Chef de centre', 'fonction', 'centre', NULL, 'chef_centre', NULL, NULL),
			('Chef de centre adjoint', 'fonction', 'centre', NULL, 'chef_centre_adjoint', NULL, NULL),
			('Chef de garde', 'fonction', 'equipe', 1, 'chef_equipe', NULL, NULL),
			('Référent pharmacie', 'mission', 'centre', 1, NULL, 'referent_pharmacie', 'croix'),
			('Ancien rôle', 'mission', 'centre', 1, NULL, NULL, NULL);
		UPDATE responsabilite SET archivee_le = '2026-01-01' WHERE nom = 'Ancien rôle';
		INSERT INTO profil_droit (profil_id, droit, perimetre_type, perimetre_id) VALUES
			(1, 'VOIR_PLANNING', 'centre', NULL), (1, 'RESERVER', 'centre', NULL), (1, 'LIRE_SALON', 'salon', 3),
			(1, 'PUBLIER_SALON', 'equipe', 1), (1, 'GERER_STOCK', 'comite', 2), (1, 'RESERVER', 'ressource', 4),
			(2, 'RESERVER', 'centre', NULL), (2, 'VOIR_PLANNING', 'centre', NULL);
		DELETE FROM profil_droit WHERE droit = 'LIRE_SALON';
		INSERT INTO responsabilite_droit (responsabilite_id, droit, verrouille) VALUES
			(1, 'GERER_ACCES', 1), (1, 'GERER_STOCK', 1), (2, 'GERER_ACCES', 1), (3, 'VALIDER_REMPLACEMENT', 1),
			(4, 'GERER_STOCK', 0), (5, 'ATTRIBUER_RESPONSABILITE', 0);
		DELETE FROM responsabilite_droit WHERE responsabilite_id = 1 AND droit = 'GERER_STOCK';
		INSERT INTO responsabilite_droit (responsabilite_id, droit, verrouille) VALUES (1, 'GERER_STOCK', 1);
	`);
}

const lignes = (sqlite: DatabaseSync, table: string) => sqlite.prepare(`SELECT rowid, * FROM ${table} ORDER BY rowid`).all();
// Tout ce qui décrit une table : colonnes, clés étrangères, index (et leurs colonnes), et sa définition, liste des droits mise à part.
function forme(sqlite: DatabaseSync, table: string) {
	const index = sqlite.prepare(`SELECT name, "unique", origin, partial FROM pragma_index_list(?) ORDER BY name`).all(table);
	const definition = String(sqlite.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table)!.sql);
	return {
		colonnes: sqlite.prepare(`SELECT * FROM pragma_table_info(?)`).all(table),
		cles: sqlite.prepare(`SELECT * FROM pragma_foreign_key_list(?)`).all(table),
		index: index.map((i) => ({ ...i, colonnes: sqlite.prepare(`SELECT * FROM pragma_index_info(?)`).all(String(i.name)) })),
		definition: definition.replace(/^CREATE TABLE [`"]\w+[`"]/, 'CREATE TABLE').replace(", 'SUIVRE_PLANNING'", '')
	};
}
const TABLES = ['profil_droit', 'responsabilite_droit'];

describe('migration 0044 : suivi des activités du planning et relance', () => {
	it('reconstruit les deux tables des droits sans perdre ni changer une ligne, rowid compris', () => {
		const sqlite = baseA0043();
		remplir(sqlite);
		const avant = Object.fromEntries(TABLES.map((t) => [t, lignes(sqlite, t)]));
		commeD1(sqlite, la0044);
		expect(Object.fromEntries(TABLES.map((t) => [t, lignes(sqlite, t)]))).toEqual(avant);
		expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
		expect(sqlite.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
		expect(sqlite.prepare(`SELECT name FROM sqlite_master WHERE name LIKE '__new_%'`).all()).toEqual([]);
	});

	it('recrée colonnes, clés, index et contraintes à l’identique, la liste des droits mise à part', () => {
		const sqlite = baseA0043();
		const avant = TABLES.map((t) => forme(sqlite, t));
		commeD1(sqlite, la0044);
		expect(TABLES.map((t) => forme(sqlite, t))).toEqual(avant);
	});

	it('accepte SUIVRE_PLANNING et refuse toujours un droit inconnu ou un périmètre faux', () => {
		const sqlite = baseA0043();
		remplir(sqlite);
		commeD1(sqlite, la0044);
		const profilDroit = (droit: string, type: string, id: number | null) => sqlite.prepare('INSERT INTO profil_droit (profil_id, droit, perimetre_type, perimetre_id) VALUES (1, ?, ?, ?)').run(droit, type, id);
		const roleDroit = (role: number, droit: string) => sqlite.prepare('INSERT INTO responsabilite_droit (responsabilite_id, droit, verrouille) VALUES (?, ?, 0)').run(role, droit);
		expect(() => profilDroit('SUIVRE_PLANNING', 'centre', null)).not.toThrow();
		expect(() => roleDroit(3, 'SUIVRE_PLANNING')).not.toThrow();
		expect(() => profilDroit('INCONNU', 'centre', null)).toThrow(/CHECK/);
		expect(() => profilDroit('VOIR_PLANNING', 'centre', 1)).toThrow(/CHECK/);
		expect(() => roleDroit(5, 'INCONNU')).toThrow(/CHECK/);
		expect(() => roleDroit(99, 'RESERVER')).toThrow(/FOREIGN KEY/);
	});

	it('ajoute la trace des relances (une par publication et par jour) et la colonne vide de la cloche, sans toucher aux lignes', () => {
		const sqlite = baseA0043();
		remplir(sqlite);
		sqlite.exec(`
			INSERT INTO personne (email, prenom, nom) VALUES ('marc@exemple.fr', 'Marc', 'Petit');
			INSERT INTO publication (mur, auteur, type, texte, cree_le) VALUES ('centre', 'planning', 'evenement', 'Manœuvre', '2026-12-01T08:00');
			INSERT INTO notification (personne_id, publication_id, cree_le) VALUES (1, 1, '2026-12-01T08:00');
		`);
		const avant = lignes(sqlite, 'notification');
		commeD1(sqlite, la0044);
		expect(lignes(sqlite, 'notification')).toEqual(avant.map((l) => ({ ...l, relance_par: null })));
		const relance = (jour: string) => sqlite.prepare(`INSERT INTO relance_evenement (publication_id, jour, par_id, le, jeton) VALUES (1, ?, 1, ?, 'x')`).run(jour, `${jour}T10:00`);
		relance('2026-12-01');
		expect(() => relance('2026-12-01')).toThrow(/UNIQUE|PRIMARY/);
		expect(() => relance('2026-12-02')).not.toThrow();
		expect(() => sqlite.prepare(`INSERT INTO relance_evenement (publication_id, jour, par_id, le, jeton) VALUES (1, '2026-12-03', 99, 'x', 'x')`).run()).toThrow(/FOREIGN KEY/);
		// Une publication effacée emporte ses relances.
		sqlite.exec('DELETE FROM notification; DELETE FROM publication WHERE id = 1');
		expect(sqlite.prepare('SELECT count(*) AS n FROM relance_evenement').get()).toEqual({ n: 0 });
	});
});
