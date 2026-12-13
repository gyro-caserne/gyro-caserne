import { eq, inArray } from 'drizzle-orm';
import type { BasePhotos } from './base.ts';
import { tenuesValides } from './casquettes.ts';
import { DonneeInvalide } from './erreurs.ts';
import { resumeErreur } from './erreur-anonyme.ts';
import { TYPES_PHOTO } from './listes.ts';
import { enTexte, octetsDe, pdf as octetsPdf, photo as octetsPhoto } from './schema-photos.ts';

// Outils partagés par les murs et la messagerie.

// Le navigateur envoie les retours à la ligne d'une zone de texte en \r\n : ramenés à \n, ils comptent pour un, comme sur l'écran.
export const sansRetourChariot = (valeur: string) => valeur.replace(/\r\n?/g, '\n');

// `feminin` : accord du message (« Question trop longue »).
export function texte(valeur: unknown, libelle: string, max: number, feminin = false): string {
	const propre = typeof valeur === 'string' ? sansRetourChariot(valeur).trim() : '';
	if (!propre) throw new DonneeInvalide(`${libelle} vide`);
	if (propre.length > max) throw new DonneeInvalide(`${libelle} trop long${feminin ? 'ue' : ''}`);
	return propre;
}

const ROLES = [
	['chef_centre', 'Chef de centre'],
	['chef_centre_adjoint', 'Adjoint'],
	['chef_equipe', 'Chef de garde']
] as const;

// Premier rôle tenu (Chef de centre, Adjoint, Chef de garde), parmi les rôles tenus du jour (requeteTenues).
export function roleDe(tenues: { personneId: number; type: string; portee: string; systeme: string | null }[], personneId: number): string | null {
	const siennes = tenuesValides(tenues.filter((t) => t.personneId === personneId));
	return ROLES.find(([systeme]) => siennes.some((t) => t.systeme === systeme))?.[1] ?? null;
}

const PHOTOS_MAX = 4;
export const TAILLE_PHOTO_MAX = 200 * 1024;

export type Photo = { type: string; donnees: Uint8Array };
export type PhotoValide = { type: (typeof TYPES_PHOTO)[number]; donnees: Uint8Array };

// Le type déclaré ne suffit pas : on vérifie les premiers octets du fichier.
function estDuType(type: string, o: Uint8Array): boolean {
	const ascii = (debut: number, fin: number) => String.fromCharCode(...o.subarray(debut, fin));
	if (type === 'image/jpeg') return o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff;
	if (type === 'image/webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
	return false;
}

// 4 photos au plus (`max`, 2 pour un commentaire), JPEG ou WebP, de 200 Ko chacune au plus.
export function exigerPhotos(valeur: Photo[] | undefined, max = PHOTOS_MAX): PhotoValide[] {
	const photos = valeur ?? [];
	if (!Array.isArray(photos)) throw new DonneeInvalide('Photos invalides');
	if (photos.length > max) throw new DonneeInvalide(`${max} photos au plus`);
	for (const p of photos) {
		if (!p || !(TYPES_PHOTO as readonly string[]).includes(p.type) || !(p.donnees instanceof Uint8Array) || !estDuType(p.type, p.donnees)) throw new DonneeInvalide('Photo JPEG ou WebP seulement');
		if (p.donnees.length > TAILLE_PHOTO_MAX) throw new DonneeInvalide('Photo trop lourde (200 Ko au plus)');
	}
	return photos as PhotoValide[];
}

// Un PDF par publication, gardé tel quel dans la base des photos. 1 Mo au plus : à 2 Mo (la limite d'une ligne D1), l'envoi
// coûtait trop de calcul au serveur (banc de la PR #157). L'aperçu est la page 1 en photo, faite par le navigateur ; le nom est
// gardé sans chemin ni extension.
export const TAILLE_PDF_MAX = 1_000_000;

export type Pdf = { nom: string; donnees: Uint8Array; pages?: number | null; apercu?: Photo | null };
export type PdfValide = { nom: string; donnees: Uint8Array; pages: number | null; apercu: PhotoValide | null };

const SIGNATURE_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

export function exigerPdf(valeur: Pdf | undefined | null): PdfValide | null {
	if (valeur === undefined || valeur === null) return null;
	if (Array.isArray(valeur)) throw new DonneeInvalide('Un seul PDF');
	const o = valeur.donnees;
	if (!(o instanceof Uint8Array) || !SIGNATURE_PDF.every((octet, i) => o[i] === octet)) throw new DonneeInvalide('PDF seulement');
	if (o.length > TAILLE_PDF_MAX) throw new DonneeInvalide('PDF trop lourd');
	const pages = valeur.pages ?? null;
	if (pages !== null && !(Number.isInteger(pages) && pages >= 1 && pages <= 100_000)) throw new DonneeInvalide('PDF invalide');
	const [apercu = null] = valeur.apercu ? exigerPhotos([valeur.apercu], 1) : [];
	const brut = typeof valeur.nom === 'string' ? valeur.nom : '';
	const nom = brut
		.split(/[\\/]/)
		.at(-1)!
		.replace(/\.pdf$/i, '')
		.replace(/[\u0000-\u001f\u007f"\p{Cf}]/gu, '')
		.trim()
		.slice(0, 120)
		.trim();
	return { nom: nom || 'Document', donnees: o, pages, apercu };
}

// Les octets d'abord, dans la base des photos ; puis `suite` écrit les références (ids dans l'ordre des photos).
// Si `suite` échoue, les octets sont effacés et l'erreur relancée. Sans photo, rien n'est écrit dans PHOTOS.
export async function avecPhotos<T>(basePhotos: BasePhotos, photos: PhotoValide[], maintenant: string, suite: (ids: number[]) => Promise<T>): Promise<T> {
	if (photos.length === 0) return suite([]);
	const [premiere, ...autres] = photos.map((p) => basePhotos.insert(octetsPhoto).values({ type: p.type, ...enTexte(p.donnees), creeLe: maintenant }).returning({ id: octetsPhoto.id }));
	const ids = (await basePhotos.batch([premiere!, ...autres])).map(([ligne]) => ligne!.id);
	try {
		return await suite(ids);
	} catch (erreur) {
		await effacerPhotos(basePhotos, ids);
		throw erreur;
	}
}

// Le PDF d'abord, dans la base des photos ; puis `suite`, avec son id (null sans PDF). Si `suite` échoue, il est effacé et l'erreur relancée.
export async function avecPdf<T>(basePhotos: BasePhotos, pdf: PdfValide | null, maintenant: string, suite: (id: number | null) => Promise<T>): Promise<T> {
	if (pdf === null) return suite(null);
	const [ligne] = await basePhotos.insert(octetsPdf).values({ ...enTexte(pdf.donnees), creeLe: maintenant }).returning({ id: octetsPdf.id });
	try {
		return await suite(ligne!.id);
	} catch (erreur) {
		await effacerPhotos(basePhotos, [], [ligne!.id]);
		throw erreur;
	}
}

// Efface des octets de photos (et de PDF, `pdfs`), par paquets de 100 (limite de D1), en une requête. Ce qui les référençait est déjà
// effacé : si l'effacement échoue, ils restent orphelins (place perdue, rien de visible), sans gêner l'agent.
export async function effacerPhotos(basePhotos: BasePhotos, ids: number[], pdfs: number[] = []): Promise<void> {
	const paquets = [];
	for (let i = 0; i < ids.length; i += 100) paquets.push(basePhotos.delete(octetsPhoto).where(inArray(octetsPhoto.id, ids.slice(i, i + 100))));
	for (let i = 0; i < pdfs.length; i += 100) paquets.push(basePhotos.delete(octetsPdf).where(inArray(octetsPdf.id, pdfs.slice(i, i + 100))));
	const [premier, ...autres] = paquets;
	if (premier) await basePhotos.batch([premier, ...autres]).catch((e) => console.warn('Octets de photos non effacés', ids.length, pdfs.length, resumeErreur(e)));
}

// Les octets d'une photo, une fois l'accès vérifié dans la base principale ; en texte ou, avant le 13/12/2026, en BLOB.
export async function lireOctets(basePhotos: BasePhotos, id: number): Promise<Photo> {
	const [ligne] = await basePhotos.select({ type: octetsPhoto.type, donnees: octetsPhoto.donnees, donneesBase64: octetsPhoto.donneesBase64 }).from(octetsPhoto).where(eq(octetsPhoto.id, id));
	if (!ligne) throw new DonneeInvalide('Photo inconnue');
	return { type: ligne.type, donnees: octetsDe(ligne) };
}
