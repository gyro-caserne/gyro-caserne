import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { apercuPdf, pdfDePublication, photo, publier, remplissagePhotos, supprimerPublication } from '../src/actions/publications.ts';
import { avecPdf, avecPhotos, effacerPhotos, lireOctets } from '../src/commun.ts';
import { octetsEcusson } from '../src/ecusson.ts';
import { effacerPdfOrphelins, effacerPhotosOrphelines } from '../src/photos-orphelines.ts';
import type { Acteur } from '../src/droits.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { fichierLu, pdf, photo as octets } from '../src/schema-photos.ts';
import { ecusson, pdfPublication, personne, photoPublication, profil, publication } from '../src/schema.ts';
import centreExemple from '../../../centres/exemple/centre.ts';
import { baseDeTest, OCTETS_EN_PARAMETRE } from './base-de-test.ts';

// Les fichiers s'écrivent en texte base64 : la liaison D1 change des octets passés en paramètre en liste de nombres (trop de calcul).
const maintenant = '2026-12-13T10:00';
const aujourdhui = '2026-12-13';
const jpeg = (taille: number) => {
	const o = new Uint8Array(taille).map((_, i) => (i * 37) % 256);
	o.set([0xff, 0xd8, 0xff, 0xe0]);
	return { type: 'image/jpeg' as const, donnees: o };
};
const fichierPdf = (taille: number) => {
	const o = new Uint8Array(taille).map((_, i) => (i * 11) % 256);
	o.set(new TextEncoder().encode('%PDF-1.7\n'));
	return o;
};
const base64 = (o: Uint8Array) => Buffer.from(o).toString('base64');
// Un fichier d'avant le 13/12/2026 : octets en BLOB, écrits tels quels dans la requête (sans paramètre).
const blob = (o: Uint8Array) => sql.raw(`x'${Buffer.from(o).toString('hex')}'`);

async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const profils = await base.select().from(profil);
	const [p] = await base
		.insert(personne)
		.values({ email: 'agent@exemple.fr', prenom: 'Agent', nom: 'Test', profilId: profils.find((x) => x.typePersonne === 'agent')!.id, statut: 'operationnel' })
		.returning();
	const agent: Acteur = { type: 'personne', id: p!.id };
	return { base, agent };
}

describe('garde : aucun octet en paramètre de requête', () => {
	it('la base de test refuse un Uint8Array ou un ArrayBuffer en paramètre, aux deux bases', async () => {
		const base = await baseDeTest();
		// drizzle enveloppe l'erreur (« Failed query ») : la raison est dans `cause`.
		const raison = (requete: Promise<unknown>) => requete.then(
			() => 'acceptée',
			(e: Error) => (e.cause instanceof Error ? e.cause.message : e.message)
		);
		expect(await raison(base.photos.run(sql`insert into photo (type, donnees, taille, cree_le) values ('image/jpeg', ${jpeg(4).donnees}, 4, ${maintenant})`))).toBe(OCTETS_EN_PARAMETRE);
		expect(await raison(base.photos.run(sql`select ${new Uint8Array([1]).buffer}`))).toBe(OCTETS_EN_PARAMETRE);
		expect(await raison(base.run(sql`select ${new Uint8Array([1])}`))).toBe(OCTETS_EN_PARAMETRE);
		expect(await raison(base.photos.run(sql`select ${'AQ=='}`))).toBe('acceptée');
		expect(await raison(base.run(sql`select ${new DataView(new ArrayBuffer(1))}`))).toBe(OCTETS_EN_PARAMETRE);
	});

	it('en production aussi : la colonne donnees refuse des octets à l’écriture, avant la base', async () => {
		const base = await baseDeTest();
		await expect(base.photos.insert(pdf).values({ donnees: new Uint8Array([0x25]), taille: 1, creeLe: maintenant })).rejects.toThrow('Octets en paramètre refusés');
	});
});

describe('écriture en texte base64', () => {
	it('photos et PDF : texte base64, BLOB vide, taille du texte ; relus à l’identique', async () => {
		const { base, agent } = await jeu();
		const photoEnvoyee = jpeg(3000);
		const apercu = jpeg(1500);
		const lePdf = fichierPdf(10_000);
		const id = await publier(base, base.photos, agent, 'vie', { type: 'message', texte: 'Note', photos: [photoEnvoyee], pdf: { nom: 'Note.pdf', donnees: lePdf, apercu } }, maintenant);
		const photos = await base.photos.select({ id: octets.id, donnees: octets.donnees, donneesBase64: octets.donneesBase64, taille: octets.taille }).from(octets).orderBy(octets.id);
		expect(photos.map((p) => [p.donnees.length, p.donneesBase64, p.taille])).toEqual([
			[0, base64(photoEnvoyee.donnees), 4000],
			[0, base64(apercu.donnees), 2000]
		]);
		const [p] = await base.photos.select().from(pdf);
		expect([p!.donnees.length, p!.donneesBase64, p!.taille]).toEqual([0, base64(lePdf), 13_336]);
		// Le poids affiché sur le mur reste celui du fichier.
		expect((await base.select({ taille: pdfPublication.taille }).from(pdfPublication))[0]!.taille).toBe(10_000);
		const [{ id: idPhoto }] = await base.select({ id: photoPublication.id }).from(photoPublication).where(eq(photoPublication.publicationId, id));
		const rendue = await photo(base, base.photos, agent, idPhoto!, aujourdhui);
		expect(rendue.donnees).toBeInstanceOf(Uint8Array);
		expect(rendue.donnees).toEqual(photoEnvoyee.donnees);
		expect((await pdfDePublication(base, base.photos, agent, id, aujourdhui)).donnees).toEqual(lePdf);
		expect((await apercuPdf(base, base.photos, agent, id, aujourdhui)).donnees).toEqual(apercu.donnees);
	});

	it('avecPhotos et avecPdf écrivent en texte, même hors des murs (messagerie, écusson, anomalies, prises de garde)', async () => {
		const base = await baseDeTest();
		const [idPhoto] = await avecPhotos(base.photos, [jpeg(10)], maintenant, async (ids) => ids);
		const idPdf = await avecPdf(base.photos, { nom: 'a', donnees: fichierPdf(20), pages: null, apercu: null }, maintenant, async (id) => id);
		expect(await base.photos.select({ b64: octets.donneesBase64, taille: octets.taille }).from(octets).where(eq(octets.id, idPhoto!))).toEqual([{ b64: base64(jpeg(10).donnees), taille: 16 }]);
		expect(await base.photos.select({ b64: pdf.donneesBase64, taille: pdf.taille }).from(pdf).where(eq(pdf.id, idPdf!))).toEqual([{ b64: base64(fichierPdf(20)), taille: 28 }]);
		expect((await lireOctets(base.photos, idPhoto!)).donnees).toEqual(jpeg(10).donnees);
	});
});

describe('fichiers d’avant le 13/12/2026, en BLOB', () => {
	it('une photo et un PDF en BLOB se relisent ; la jauge compte les deux formats ; l’effacement les retire', async () => {
		const { base, agent } = await jeu();
		const vieillePhoto = jpeg(300);
		const vieuxPdf = fichierPdf(500);
		const [ph] = await base.photos.insert(octets).values({ type: 'image/jpeg', donnees: blob(vieillePhoto.donnees), taille: 300, creeLe: '2026-11-01T10:00' }).returning({ id: octets.id });
		const [pd] = await base.photos.insert(pdf).values({ donnees: blob(vieuxPdf), taille: 500, creeLe: '2026-11-01T10:00' }).returning({ id: pdf.id });
		const [pub] = await base.insert(publication).values({ mur: 'vie', auteur: `personne:${agent.type === 'personne' ? agent.id : 0}`, type: 'message', texte: 'Ancienne', creeLe: '2026-11-01T10:00' }).returning();
		await base.insert(photoPublication).values({ publicationId: pub!.id, ordre: 0, type: 'image/jpeg', photoId: ph!.id });
		await base.insert(pdfPublication).values({ publicationId: pub!.id, pdfId: pd!.id, apercuId: ph!.id, nom: 'Ancien', pages: 1, taille: 500 });
		const [{ id: idPhoto }] = await base.select({ id: photoPublication.id }).from(photoPublication);
		expect((await photo(base, base.photos, agent, idPhoto!, aujourdhui)).donnees).toEqual(vieillePhoto.donnees);
		expect((await pdfDePublication(base, base.photos, agent, pub!.id, aujourdhui)).donnees).toEqual(vieuxPdf);
		expect((await apercuPdf(base, base.photos, agent, pub!.id, aujourdhui)).donnees).toEqual(vieillePhoto.donnees);
		// Une nouvelle photo à côté : la jauge additionne octets des anciennes et texte des nouvelles.
		await avecPhotos(base.photos, [jpeg(3000)], maintenant, async () => {});
		expect((await remplissagePhotos(base.photos)).octets).toBe(300 + 500 + 4000);
		await supprimerPublication(base, base.photos, agent, pub!.id, maintenant);
		expect(await base.photos.select({ id: pdf.id }).from(pdf)).toEqual([]);
		expect((await base.photos.select({ id: octets.id }).from(octets)).map((o) => o.id)).not.toContain(ph!.id);
		await effacerPhotos(base.photos, (await base.photos.select({ id: octets.id }).from(octets)).map((o) => o.id));
		expect(await base.photos.select().from(octets)).toEqual([]);
	});

	it('se relisent en texte : SQLite rend hex(donnees), jamais le BLOB', async () => {
		const base = await baseDeTest();
		const [ph] = await base.photos.insert(octets).values({ type: 'image/jpeg', donnees: blob(jpeg(50).donnees), taille: 50, creeLe: maintenant }).returning({ id: octets.id });
		// Ce que rend la base : du texte seulement.
		expect(await base.photos.select(fichierLu(octets)).from(octets).where(eq(octets.id, ph!.id))).toEqual([{ donneesBase64: null, hex: Buffer.from(jpeg(50).donnees).toString('hex').toUpperCase() }]);
		expect((await lireOctets(base.photos, ph!.id)).donnees).toEqual(jpeg(50).donnees);
	});

	it('l’écusson en BLOB se relit (chemin hors des murs)', async () => {
		const base = await baseDeTest();
		const [ph] = await base.photos.insert(octets).values({ type: 'image/jpeg', donnees: blob(jpeg(80).donnees), taille: 80, creeLe: maintenant }).returning({ id: octets.id });
		await base.insert(ecusson).values({ id: 1, photoId: ph!.id, modifieLe: maintenant });
		expect(await octetsEcusson(base, base.photos, ph!.id)).toEqual({ type: 'image/jpeg', donnees: jpeg(80).donnees });
	});

	it('le ménage de nuit efface une photo et un PDF orphelins en BLOB', async () => {
		const base = await baseDeTest();
		const vieux = '2026-10-01T10:00';
		await base.photos.insert(octets).values({ type: 'image/jpeg', donnees: blob(jpeg(10).donnees), taille: 10, creeLe: vieux });
		await base.photos.insert(pdf).values({ donnees: blob(fichierPdf(20)), taille: 20, creeLe: vieux });
		expect(await effacerPhotosOrphelines(base, base.photos, '2026-11-10T03:30')).toBe(1);
		expect(await effacerPdfOrphelins(base, base.photos, '2026-11-10T03:30')).toBe(1);
		expect(await base.photos.select({ id: octets.id }).from(octets)).toEqual([]);
		expect(await base.photos.select({ id: pdf.id }).from(pdf)).toEqual([]);
	});
});
