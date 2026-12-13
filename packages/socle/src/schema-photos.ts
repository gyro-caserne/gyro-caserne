import { sql } from 'drizzle-orm';
import { check, customType, integer, sqliteTable, text, type SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { checkDans, TYPES_PHOTO } from './listes.ts';

// Base des photos (liaison PHOTOS), à part de la base principale : une base D1 gratuite tient 500 Mo au plus.
// Voir docs/decisions/0010-photos-dans-leur-base.md.

// Les fichiers s'écrivent en texte base64 (`donnees_base64`) : la liaison D1 change des octets passés en paramètre en liste de
// nombres, puis en JSON, et relit un BLOB de la même façon (un ancien BLOB se lit donc en hexadécimal), soit environ 200 ms de calcul pour 1 Mo (10 ms permises par requête).
// `donnees` (BLOB) ne garde que les fichiers d'avant le 13/12/2026, jamais transformés ; il reste vide (x'') pour les nouveaux.
// Ne jamais lire `donnees` directement : passer par `fichierLu` et `octetsDe`, qui lisent les deux formats en texte.
// Écrire des octets en paramètre est refusé : un nouveau fichier passe par `enTexte`.
const octets = customType<{ data: Uint8Array; driverData: ArrayBuffer | Uint8Array | number[] }>({
	dataType: () => 'blob',
	toDriver: () => {
		throw new Error('Octets en paramètre refusés : écrire le fichier en texte base64 (enTexte)');
	},
	fromDriver: (valeur) => (valeur instanceof Uint8Array ? valeur : new Uint8Array(valeur))
});

// `taille` : place prise en base, pour la jauge sans relire les fichiers (octets du BLOB, ou caractères du texte base64).
export const photo = sqliteTable(
	'photo',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		type: text('type', { enum: TYPES_PHOTO }).notNull(),
		donnees: octets('donnees').notNull(),
		taille: integer('taille').notNull(),
		creeLe: text('cree_le').notNull(),
		donneesBase64: text('donnees_base64')
	},
	() => [check('photo_type', checkDans('type', TYPES_PHOTO))]
);

// Le PDF d'une publication, tel quel (1 Mo au plus, voir TAILLE_PDF_MAX) ; sa référence est dans pdf_publication.
export const pdf = sqliteTable('pdf', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	donnees: octets('donnees').notNull(),
	taille: integer('taille').notNull(),
	creeLe: text('cree_le').notNull(),
	donneesBase64: text('donnees_base64')
});

// Les colonnes à écrire pour un nouveau fichier : le texte base64, un BLOB vide écrit tel quel dans la requête (aucun octet en
// paramètre), et la place prise. `Buffer` (nodejs_compat) : le moins coûteux qui marche sous workerd comme sous Node.
export function enTexte(o: Uint8Array) {
	const texte = Buffer.from(o.buffer, o.byteOffset, o.byteLength).toString('base64');
	return { donnees: sql`x''`, donneesBase64: texte, taille: texte.length };
}

// Ce qu'il faut lire d'un fichier : son texte base64 ou, pour un ancien BLOB, ses octets en hexadécimal, lus par SQLite.
// Ainsi D1 rend toujours du texte, jamais une liste de nombres (environ 20 ms de calcul pour une ancienne photo de 200 Ko).
export const fichierLu = (table: { donnees: SQLiteColumn; donneesBase64: SQLiteColumn }) => ({
	donneesBase64: sql<string | null>`${table.donneesBase64}`,
	hex: sql<string | null>`CASE WHEN ${table.donneesBase64} IS NULL THEN hex(${table.donnees}) END`
});

// Les octets d'un fichier lu par `fichierLu`, en texte (nouveau) ou en BLOB (d'avant le 13/12/2026). Une copie : sous Node,
// un petit fichier décodé serait sinon une vue dans un bloc de mémoire partagé.
export function octetsDe(ligne: { donneesBase64: string | null; hex: string | null }): Uint8Array {
	return new Uint8Array(ligne.donneesBase64 !== null ? Buffer.from(ligne.donneesBase64, 'base64') : Buffer.from(ligne.hex ?? '', 'hex'));
}
