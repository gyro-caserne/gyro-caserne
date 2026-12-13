import { sql } from 'drizzle-orm';
import { check, customType, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { checkDans, TYPES_PHOTO } from './listes.ts';

// Base des photos (liaison PHOTOS), à part de la base principale : une base D1 gratuite tient 500 Mo au plus.
// Voir docs/decisions/0010-photos-dans-leur-base.md.

// Les fichiers s'écrivent en texte base64 (`donnees_base64`) : la liaison D1 change des octets passés en paramètre en liste de
// nombres, puis en JSON, et relit un BLOB de la même façon, soit environ 200 ms de calcul pour 1 Mo (10 ms permises par requête).
// `donnees` (BLOB) ne garde que les fichiers d'avant le 13/12/2026, jamais transformés ; il reste vide (x'') pour les nouveaux.
// D1 rend un BLOB en liste de nombres ou en ArrayBuffer, SQLite de Node en Uint8Array : toujours relu en Uint8Array.
const octets = customType<{ data: Uint8Array; driverData: ArrayBuffer | Uint8Array | number[] }>({
	dataType: () => 'blob',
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

// Les octets d'un fichier, qu'il soit en texte (nouveau) ou en BLOB (d'avant le 13/12/2026).
export function octetsDe(ligne: { donnees: Uint8Array; donneesBase64: string | null }): Uint8Array {
	if (ligne.donneesBase64 === null) return ligne.donnees;
	const b = Buffer.from(ligne.donneesBase64, 'base64');
	return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
}
