import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dossier = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort();
const instructions = (nom: string) => readFileSync(new URL(nom, dossier), 'utf8').split('--> statement-breakpoint');

describe('migration 0043 : armement des gardes', () => {
	it('ne fait qu’ajouter des tables vides et leurs index, sans toucher au réglage d’armement', () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON');
		for (const f of migrations.filter((f) => f < '0043_')) for (const i of instructions(f)) sqlite.exec(i);
		sqlite.exec(`INSERT INTO reglage_armement (id, valeur) VALUES (1, '{"engins":[],"niveaux":{}}')`);
		const migration = migrations.find((f) => f.startsWith('0043_'))!;
		for (const i of instructions(migration)) expect(i.trim()).toMatch(/^CREATE (UNIQUE )?(TABLE|INDEX) /);
		for (const i of instructions(migration)) sqlite.exec(i);
		expect(sqlite.prepare('SELECT valeur FROM reglage_armement').all()).toEqual([{ valeur: '{"engins":[],"niveaux":{}}' }]);
		for (const t of ['garde_armement', 'alerte_garde', 'renfort_garde', 'avis_armement']) expect(sqlite.prepare(`SELECT count(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
	});

	it('les marques du journal (mise en service, déjà fait aujourd’hui) se lisent par un index, sans parcourir le journal', () => {
		const sqlite = new DatabaseSync(':memory:');
		for (const f of migrations) for (const i of instructions(f)) sqlite.exec(i);
		const plan = (requete: string) => (sqlite.prepare(`EXPLAIN QUERY PLAN ${requete}`).all() as { detail: string }[]).map((l) => l.detail).join(' ; ');
		expect(plan(`SELECT 1 FROM journal j WHERE j.action = 'armement_en_service'`)).toMatch(/USING (COVERING )?INDEX journal_action/);
		expect(plan(`SELECT 1 FROM journal WHERE action = 'armement_du_matin' AND quand >= '2026-11-09T00:00' AND quand < '2026-11-10T00:00' LIMIT 1`)).toMatch(/USING (COVERING )?INDEX journal_action \(action=\? AND quand>\? AND quand<\?\)/);
	});
});
