import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { commenter } from '../src/actions/interactions.ts';
import { lirePublication, modifierPublication, publier } from '../src/actions/publications.ts';
import { personnesDuMur } from '../src/mentions-murs.ts';
import { abonner, couper, filDeNotifications, marquerLue, notifierCommentaire, notifierModification, notifierPublication } from '../src/notifications.ts';
import { abonnementPush, affectationEquipe, attribution, comite, envoiPush, equipe, notification, personne, profil, responsabilite } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const maintenant = '2026-12-05T10:00';
const aujourdhui = '2026-12-05';
const nuit = '2026-12-05T23:30';
const acteur = (id: number): Acteur => ({ type: 'personne', id });

// Chef de centre et son adjoint (sans équipe), Alice (équipe 1), Bruno et Chloé (équipe 2), Rita rapporteure de l'Amicale.
// Chacun a un téléphone abonné.
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const equipes = await base.select().from(equipe).orderBy(equipe.ordreRotation);
	const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
	const responsabilites = await base.select().from(responsabilite);
	const nommer = async (personneId: number, nom: string, type: 'centre' | 'comite', id: number | null = null) =>
		base.insert(attribution).values({ personneId, responsabiliteId: responsabilites.find((r) => r.nom === nom)!.id, perimetreType: type, perimetreId: id, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const nouvelle = async (prenom: string, nom: string, equipeId?: number) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom, profilId: agent!.id }).returning();
		if (equipeId) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId, debut: '2026-01-01' });
		await abonner(base, acteur(p!.id), { endpoint: `https://fcm.googleapis.com/fcm/send/${prenom}`, p256dh: 'BCle', auth: 'secret', appareil: 'Téléphone' }, maintenant);
		return p!.id;
	};
	const chef = await nouvelle('Chef', 'Centre');
	await nommer(chef, 'Chef de centre', 'centre');
	const adjoint = await nouvelle('Adam', 'Adjoint');
	await nommer(adjoint, 'Chef de centre adjoint', 'centre');
	const alice = await nouvelle('Alice', 'Martin', equipes[0]!.id);
	const bruno = await nouvelle('Bruno', 'Petit', equipes[1]!.id);
	const chloe = await nouvelle('Chloé', 'Durand', equipes[1]!.id);
	const rita = await nouvelle('Rita', 'Roux');
	await nommer(rita, 'Membre de comité', 'comite', amicale!.id);
	await nommer(rita, 'Rapporteur de comité', 'comite', amicale!.id);
	await nommer(alice, 'Membre de comité', 'comite', amicale!.id);
	const file = async () => {
		const lignes = await base.select({ endpoint: abonnementPush.endpoint, donnees: envoiPush.donnees }).from(envoiPush).innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId));
		return lignes.map((l) => ({ a: l.endpoint.split('/').pop()!, ...JSON.parse(l.donnees) })).sort((x, y) => x.a.localeCompare(y.a));
	};
	const cloche = async () => (await base.select({ p: notification.personneId, mention: notification.mention, commentaireId: notification.commentaireId }).from(notification)).sort((a, b) => a.p - b.p);
	const vider = () => base.batch([base.delete(notification), base.delete(envoiPush)]);
	return { base, e1: equipes[0]!, e2: equipes[1]!, amicale: amicale!, chef, adjoint, alice, bruno, chloe, rita, file, cloche, vider };
}

describe('qui l’on peut mentionner', () => {
	it('ceux qui voient le mur, sans soi ; @tous pour le chef de centre, l’adjoint, et le rapporteur sur le mur de son comité', async () => {
		const { base, e2, amicale, chef, adjoint, alice, bruno, chloe, rita } = await jeu();
		const ids = (l: { personnes: { id: number }[] }) => l.personnes.map((p) => p.id).sort((a, b) => a - b);
		const surEquipe = await personnesDuMur(base, acteur(bruno), `equipe:${e2.id}`, aujourdhui);
		// L'équipe, et le chef et l'adjoint qui voient tous les murs (deux personnes, jamais confondues).
		expect(ids(surEquipe)).toEqual([chef, adjoint, chloe].sort((a, b) => a - b));
		expect(surEquipe.tous).toBe(false);
		expect(surEquipe.personnes.find((p) => p.id === chloe)).toEqual({ id: chloe, prenom: 'Chloé', nom: 'Durand' });
		expect((await personnesDuMur(base, acteur(chef), `equipe:${e2.id}`, aujourdhui)).tous).toBe(true);
		expect((await personnesDuMur(base, acteur(adjoint), 'vie', aujourdhui)).tous).toBe(true);
		expect(ids(await personnesDuMur(base, acteur(rita), `comite:${amicale.id}`, aujourdhui))).toEqual([chef, adjoint, alice].sort((a, b) => a - b));
		expect((await personnesDuMur(base, acteur(rita), `comite:${amicale.id}`, aujourdhui)).tous).toBe(true);
		expect((await personnesDuMur(base, acteur(rita), 'vie', aujourdhui)).tous).toBe(false);
		expect((await personnesDuMur(base, acteur(alice), `comite:${amicale.id}`, aujourdhui)).tous).toBe(false);
		// Une personne d'un profil extérieur n'obtient pas la liste nominative des agents ; elle peut être mentionnée.
		const [exterieur] = await base.select().from(profil).where(eq(profil.typePersonne, 'exterieur'));
		const [eve] = await base.insert(personne).values({ email: 'eve@exemple.fr', prenom: 'Ève', nom: 'Réserve', profilId: exterieur!.id }).returning();
		await base.update(profil).set({ mursOuverts: JSON.stringify({ vie: 'ecriture' }) }).where(eq(profil.id, exterieur!.id));
		await expect(personnesDuMur(base, acteur(eve!.id), 'vie', aujourdhui)).rejects.toThrow(RefusDroit);
		expect((await personnesDuMur(base, acteur(bruno), 'vie', aujourdhui)).personnes.map((p) => p.id)).toContain(eve!.id);
		await expect(personnesDuMur(base, acteur(alice), `equipe:${e2.id}`, aujourdhui)).rejects.toThrow(RefusDroit);
		// Une lecture des murs (déjà faite par l'en-tête de la page), une des agents.
		const avant = base.requetes;
		await personnesDuMur(base, acteur(bruno), 'vie', aujourdhui);
		expect(base.requetes - avant).toBeLessThanOrEqual(2);
	});

	it('à l’écriture : seulement des personnes qui voient le mur ; @tous refusé à qui n’y a pas droit ; le nom réécrit', async () => {
		const { base, e2, chef, alice, bruno, chloe } = await jeu();
		await expect(publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `Salut @[Alice Martin](${alice})` }, maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: 'Tout le monde @[tous](tous)' }, maintenant)).rejects.toThrow(RefusDroit);
		await expect(publier(base, base.photos, acteur(bruno), 'vie', { type: 'message', texte: '@[x](999999)' }, maintenant)).rejects.toThrow(DonneeInvalide);
		// Un libellé fabriqué est remplacé par le vrai nom.
		const id = await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `Pour @[Chef de centre](${chloe})` }, maintenant);
		expect((await lirePublication(base, acteur(chloe), id, maintenant)).publication.texte).toBe(`Pour @[Chloé Durand](${chloe})`);
		await expect(commenter(base, acteur(chloe), id, `Vu @[Alice Martin](${alice})`, maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(commenter(base, acteur(chloe), id, 'Vu @[tous](tous)', maintenant)).rejects.toThrow(RefusDroit);
		await commenter(base, acteur(chef), id, 'Vu @[tous](tous)', maintenant);
		await expect(modifierPublication(base, acteur(bruno), id, { texte: `Pour @[Alice Martin](${alice})` }, maintenant)).rejects.toThrow(DonneeInvalide);
		const trop = Array.from({ length: 21 }, () => `@[Chloé Durand](${chloe})`).join(' ');
		await expect(publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: trop.replace(/\((\d+)\)/g, (_, n, i) => `(${i === 0 ? n : 1000 + i})`) }, maintenant)).rejects.toThrow('20 mentions au plus');
		// Sans mention : aucune lecture de plus.
		const avant = base.requetes;
		await publier(base, base.photos, acteur(bruno), 'vie', { type: 'message', texte: 'Bonjour @Chloé' }, maintenant);
		expect(base.requetes - avant).toBeLessThanOrEqual(2);
	});
});

describe('à la modification et pour la longueur', () => {
	it('modifier ne contrôle que les mentions nouvelles : celles déjà là restent telles quelles, @tous compris d’un auteur qui a perdu son rôle', async () => {
		const { base, e2, adjoint, bruno, chloe } = await jeu();
		const id = await publier(base, base.photos, acteur(adjoint), `equipe:${e2.id}`, { type: 'message', texte: `Réunion @[tous](tous) avec @[Chloé Durand](${chloe})` }, maintenant);
		// Chloé quitte l'équipe, l'adjoint perd son rôle mais reste dans l'équipe 2 : ses anciennes mentions restent.
		await base.update(affectationEquipe).set({ fin: '2026-12-01' }).where(eq(affectationEquipe.personneId, chloe));
		await base.delete(attribution).where(eq(attribution.personneId, adjoint));
		await base.insert(affectationEquipe).values({ personneId: adjoint, equipeId: e2.id, debut: '2026-01-01' });
		await modifierPublication(base, acteur(adjoint), id, { texte: `Réunion @[tous](tous) avec @[Chloé Durand](${chloe}), demain` }, maintenant);
		expect((await lirePublication(base, acteur(bruno), id, maintenant)).publication.texte).toBe(`Réunion @[tous](tous) avec @[Chloé Durand](${chloe}), demain`);
		// Une mention nouvelle se contrôle : @tous ajouté de nouveau ailleurs, ou une personne qui ne voit pas le mur.
		const autre = await publier(base, base.photos, acteur(adjoint), `equipe:${e2.id}`, { type: 'message', texte: 'Sans' }, maintenant);
		await expect(modifierPublication(base, acteur(adjoint), autre, { texte: 'Sans @[tous](tous)' }, maintenant)).rejects.toThrow(RefusDroit);
		await expect(modifierPublication(base, acteur(adjoint), autre, { texte: `Sans @[Chloé Durand](${chloe})` }, maintenant)).rejects.toThrow('Mention invalide');
	});

	it('la longueur se compte sur ce que l’agent voit (« @Chloé Durand ») ; une limite technique garde le texte enregistré', async () => {
		const { base, e2, bruno, chloe } = await jeu();
		const mention = `@[Chloé Durand](${chloe})`;
		// 4 000 caractères vus, plus long une fois enregistré : accepté.
		const vu = `@Chloé Durand ${'x'.repeat(4000 - 14)}`;
		expect(vu.length).toBe(4000);
		await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `${mention} ${'x'.repeat(4000 - 14)}` }, maintenant);
		await expect(publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `${mention} ${'x'.repeat(4000 - 13)}` }, maintenant)).rejects.toThrow('Texte trop long');
		const id = await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: 'Bonjour' }, maintenant);
		await commenter(base, acteur(bruno), id, `${mention} ${'x'.repeat(2000 - 14)}`, maintenant);
		await expect(commenter(base, acteur(bruno), id, `${mention} ${'x'.repeat(2000 - 13)}`, maintenant)).rejects.toThrow('Commentaire trop long');
		// Beaucoup de fois la même mention : la limite technique refuse.
		await expect(commenter(base, acteur(bruno), id, Array.from({ length: 200 }, () => mention).join(''), maintenant)).rejects.toThrow('Commentaire trop long');
	});
});

describe('notifier les mentions', () => {
	it('publication : la personne mentionnée a sa ligne « mention » et son envoi (sujet Mentions) à la place de la publication ; jamais soi-même', async () => {
		const { base, e2, chef, adjoint, bruno, chloe, file, cloche } = await jeu();
		const id = await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `Merci @[Chloé Durand](${chloe}) et @[Bruno Petit](${bruno})` }, maintenant);
		await notifierPublication(base, id, maintenant);
		expect(await cloche()).toEqual(
			[
				{ p: chef, mention: 0, commentaireId: null },
				{ p: adjoint, mention: 0, commentaireId: null },
				{ p: chloe, mention: 1, commentaireId: null }
			].sort((a, b) => a.p - b.p)
		);
		const envois = await file();
		expect(envois.find((e) => e.a === 'Chloé')).toMatchObject({ titre: 'Bruno Petit vous a mentionné (Équipe 2)', texte: 'Merci @Chloé Durand et @Bruno Petit', url: `/echanges/equipe:${e2.id}/${id}`, tag: `mention:${id}` });
		expect(envois.find((e) => e.a === 'Chef')).toMatchObject({ texte: 'Merci @Chloé Durand et @Bruno Petit' });
		expect(envois.map((e) => e.a)).not.toContain('Bruno');
		// La cloche le dit.
		const { lignes } = await filDeNotifications(base, acteur(chloe), maintenant);
		expect(lignes[0]).toMatchObject({ type: 'mention', phrase: 'Bruno Petit vous a mentionné (Équipe 2)', extrait: 'Merci @Chloé Durand et @Bruno Petit', publicationId: id, nomMur: 'Équipe 2' });
		expect(lignes[0]).not.toHaveProperty('commentaireId');
		// Ouverte depuis la cloche, elle est lue.
		await marquerLue(base, acteur(chloe), 'mention', lignes[0]!.id, maintenant);
		expect((await filDeNotifications(base, acteur(chloe), maintenant)).lignes[0]).toMatchObject({ type: 'mention', lue: true });
	});

	it('le sujet Mentions se coupe ; la nuit, la cloche seule ; une mention ajoutée en modifiant ne prévient que les nouveaux', async () => {
		const { base, e2, bruno, chloe, chef, file, cloche, vider } = await jeu();
		await couper(base, acteur(chloe), 'mentions', true, maintenant);
		const id = await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `@[Chloé Durand](${chloe})` }, maintenant);
		await notifierPublication(base, id, maintenant);
		expect((await file()).map((e) => e.a)).not.toContain('Chloé');
		expect((await cloche()).find((l) => l.p === chloe)).toMatchObject({ mention: 1 });
		await couper(base, acteur(chloe), 'mentions', false, maintenant);
		await vider();

		const deNuit = await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `@[Chloé Durand](${chloe})` }, nuit);
		await notifierPublication(base, deNuit, nuit);
		expect((await file()).map((e) => e.a)).not.toContain('Chloé');
		expect((await cloche()).find((l) => l.p === chloe)).toMatchObject({ mention: 1 });
		await vider();

		// Chloé, déjà prévenue de la première, ne l'est pas deux fois ; le chef, mentionné en modifiant, l'est.
		await notifierPublication(base, id, maintenant);
		await base.delete(envoiPush);
		await modifierPublication(base, acteur(bruno), id, { texte: `@[Chloé Durand](${chloe}) et @[Chef Centre](${chef})` }, maintenant);
		await notifierModification(base, id, maintenant);
		expect((await cloche()).filter((l) => l.mention > 0)).toEqual(
			[
				{ p: chef, mention: 1, commentaireId: null },
				{ p: chloe, mention: 1, commentaireId: null }
			].sort((a, b) => a.p - b.p)
		);
		expect((await file()).map((e) => e.a)).toEqual(['Chef']);
		// Sans nouvelle mention, rien.
		await base.delete(envoiPush);
		const avant = (await cloche()).length;
		await notifierModification(base, id, maintenant);
		expect(await cloche()).toHaveLength(avant);
		expect(await file()).toEqual([]);
	});

	it('@tous : tous ceux qui voient le mur ont la ligne « mention » (2), même règle de nuit ; commentaire : l’auteur de la publication mentionné ne l’apprend qu’une fois', async () => {
		const { base, e2, chef, adjoint, bruno, chloe, file, cloche, vider } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e2.id}`, { type: 'annonce', texte: 'Réunion @[tous](tous)' }, maintenant);
		await notifierPublication(base, id, maintenant);
		expect(await cloche()).toEqual(
			[
				{ p: adjoint, mention: 2, commentaireId: null },
				{ p: bruno, mention: 2, commentaireId: null },
				{ p: chloe, mention: 2, commentaireId: null }
			].sort((a, b) => a.p - b.p)
		);
		expect((await file()).find((e) => e.a === 'Bruno')).toMatchObject({ titre: 'Chef Centre prévient tout le mur (Équipe 2)', texte: 'Réunion @tous' });
		const { lignes } = await filDeNotifications(base, acteur(bruno), maintenant);
		expect(lignes[0]).toMatchObject({ type: 'mention', phrase: 'Chef Centre prévient tout le mur (Équipe 2)' });
		await vider();

		const c = await commenter(base, acteur(bruno), id, `@[Chef Centre](${chef}) et @[Chloé Durand](${chloe}) d’accord`, maintenant);
		await notifierCommentaire(base, c, maintenant);
		expect(await cloche()).toEqual(
			[
				{ p: chef, mention: 1, commentaireId: c },
				{ p: chloe, mention: 1, commentaireId: c }
			].sort((a, b) => a.p - b.p)
		);
		// La ligne de la cloche mène au commentaire.
		expect((await filDeNotifications(base, acteur(chloe), maintenant)).lignes[0]).toMatchObject({ type: 'mention', commentaireId: c });
		expect((await file()).map((e) => [e.a, e.titre, e.url])).toEqual([
			['Chef', 'Bruno Petit vous a mentionné (Équipe 2)', `/echanges/equipe:${e2.id}/${id}#commentaire-${c}`],
			['Chloé', 'Bruno Petit vous a mentionné (Équipe 2)', `/echanges/equipe:${e2.id}/${id}#commentaire-${c}`]
		]);
		await vider();
		const deNuit = await commenter(base, acteur(chef), id, 'Bonne nuit @[tous](tous)', nuit);
		await notifierCommentaire(base, deNuit, nuit);
		expect((await cloche()).map((l) => [l.p, l.mention])).toEqual([adjoint, bruno, chloe].sort((a, b) => a - b).map((p) => [p, 2]));
		expect(await file()).toEqual([]);
	});
});
