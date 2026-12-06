import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { commenter, supprimerCommentaire } from '../src/actions/interactions.ts';
import { lirePublication, modifierPublication, publier, supprimerPublication } from '../src/actions/publications.ts';
import { avecLimiteTous, personnesDuMur } from '../src/mentions-murs.ts';
import { affectationEquipe, attribution, comite, equipe, mentionTous, personne, profil, responsabilite, responsabiliteDroit } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const maintenant = '2026-12-05T10:00';
const aujourdhui = '2026-12-05';
const acteur = (id: number): Acteur => ({ type: 'personne', id });
const DEJA = 'Tout le mur déjà prévenu aujourd’hui';
const tous = (texte = 'Pharmacie rangée') => ({ type: 'message' as const, texte: `${texte} @[tous](tous)` });

// Chef de centre ; Rita rapporteure de l'Amicale ; Paul (équipe 1, membre de l'Amicale) tient « Référent matériel » pour le centre ;
// Léa (équipe 2) tient « Annonces de l'équipe » pour l'équipe 2 ; Bruno (équipe 2) n'a rien.
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const [e1, e2] = await base.select().from(equipe).orderBy(equipe.ordreRotation);
	const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
	const role = async (nom: string, portee: 'centre' | 'equipe') => {
		const [r] = await base.insert(responsabilite).values({ nom, nature: 'mission', typePerimetre: portee }).returning();
		await base.insert(responsabiliteDroit).values({ responsabiliteId: r!.id, droit: 'MENTIONNER_TOUS' });
		return r!.id;
	};
	const nommer = async (personneId: number, responsabiliteId: number, type: 'centre' | 'equipe' | 'comite', id: number | null = null) =>
		base.insert(attribution).values({ personneId, responsabiliteId, perimetreType: type, perimetreId: id, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const systeme = async (nom: string) => (await base.select().from(responsabilite).where(eq(responsabilite.nom, nom)))[0]!.id;
	const nouvelle = async (prenom: string, equipeId?: number) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		if (equipeId) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId, debut: '2026-01-01' });
		return p!.id;
	};
	const chef = await nouvelle('Chef');
	await nommer(chef, await systeme('Chef de centre'), 'centre');
	const rita = await nouvelle('Rita');
	await nommer(rita, await systeme('Membre de comité'), 'comite', amicale!.id);
	await nommer(rita, await systeme('Rapporteur de comité'), 'comite', amicale!.id);
	const paul = await nouvelle('Paul', e1!.id);
	await nommer(paul, await role('Référent matériel', 'centre'), 'centre');
	await nommer(paul, await systeme('Membre de comité'), 'comite', amicale!.id);
	const lea = await nouvelle('Léa', e2!.id);
	await nommer(lea, await role('Annonces de l’équipe', 'equipe'), 'equipe', e2!.id);
	const bruno = await nouvelle('Bruno', e2!.id);
	// Marc (équipe 1) tient un rôle tenu pour l'équipe 2, dont il n'est pas membre.
	const marc = await nouvelle('Marc', e1!.id);
	await nommer(marc, await role('Annonces de l’autre équipe', 'equipe'), 'equipe', e2!.id);
	const traces = () => base.select({ personneId: mentionTous.personneId, jour: mentionTous.jour }).from(mentionTous);
	return { base, e1: e1!, e2: e2!, amicale: amicale!, chef, rita, paul, lea, bruno, marc, traces };
}

describe('droit « Mentionner tout le mur »', () => {
	it('portée du rôle : tenu pour le centre, les murs où il publie ; pour une équipe, le mur de cette équipe', async () => {
		const { base, e1, e2, amicale, paul, lea, bruno } = await jeu();
		const peut = async (id: number, cle: string) => (await personnesDuMur(base, acteur(id), cle, aujourdhui)).tous;
		expect(await peut(paul, 'vie')).toBe(true);
		expect(await peut(paul, `equipe:${e1.id}`)).toBe(true);
		expect(await peut(paul, `comite:${amicale.id}`)).toBe(true);
		// Le centre : seuls le chef et l'adjoint y publient.
		expect(await peut(paul, 'centre')).toBe(false);
		expect(await peut(lea, `equipe:${e2.id}`)).toBe(true);
		expect(await peut(lea, 'vie')).toBe(false);
		expect(await peut(bruno, `equipe:${e2.id}`)).toBe(false);
		await expect(publier(base, base.photos, acteur(lea), 'vie', tous(), maintenant)).rejects.toThrow(RefusDroit);
		const id = await publier(base, base.photos, acteur(bruno), 'vie', { type: 'message', texte: 'Bonjour' }, maintenant);
		// Un commentaire aussi, sur un mur où il publie.
		await expect(commenter(base, acteur(paul), id, 'Vu @[tous](tous)', maintenant)).resolves.toBeGreaterThan(0);
		// Une lecture des murs, une des agents (et de la trace du jour) : pas de requête de plus pour la suggestion.
		const avant = base.requetes;
		await personnesDuMur(base, acteur(paul), 'vie', aujourdhui);
		expect(base.requetes - avant).toBeLessThanOrEqual(2);
	});

	it('un @tous par jour (jour de Paris) : refus clair au-delà, publication ou commentaire, et plus proposé dans les suggestions', async () => {
		const { base, e1, paul, traces } = await jeu();
		const id = await publier(base, base.photos, acteur(paul), 'vie', tous(), maintenant);
		expect(await traces()).toEqual([{ personneId: paul, jour: aujourdhui }]);
		expect((await personnesDuMur(base, acteur(paul), 'vie', aujourdhui)).tous).toBe(false);
		expect((await personnesDuMur(base, acteur(paul), `equipe:${e1.id}`, aujourdhui)).tous).toBe(false);
		await expect(publier(base, base.photos, acteur(paul), `equipe:${e1.id}`, tous(), '2026-12-05T23:59')).rejects.toThrow(new DonneeInvalide(DEJA));
		await expect(commenter(base, acteur(paul), id, 'Et aussi @[tous](tous)', maintenant)).rejects.toThrow(new DonneeInvalide(DEJA));
		// Une mention d'une personne reste permise.
		await commenter(base, acteur(paul), id, 'Merci', maintenant);
		// Le lendemain, à minuit passé à Paris.
		expect((await personnesDuMur(base, acteur(paul), 'vie', '2026-12-06')).tous).toBe(true);
		await publier(base, base.photos, acteur(paul), `equipe:${e1.id}`, tous(), '2026-12-06T00:01');
		expect(await traces()).toEqual([
			{ personneId: paul, jour: aujourdhui },
			{ personneId: paul, jour: '2026-12-06' }
		]);
	});

	it('à la modification : le @tous déjà là reste, sans compter ; un @tous ajouté compte', async () => {
		const { base, paul, traces } = await jeu();
		const id = await publier(base, base.photos, acteur(paul), 'vie', tous(), maintenant);
		await modifierPublication(base, acteur(paul), id, { texte: 'Pharmacie rangée @[tous](tous), merci' }, maintenant);
		expect((await lirePublication(base, acteur(paul), id, maintenant)).publication.texte).toBe('Pharmacie rangée @[tous](tous), merci');
		expect(await traces()).toHaveLength(1);
		const autre = await publier(base, base.photos, acteur(paul), 'vie', { type: 'message', texte: 'Sans' }, maintenant);
		await expect(modifierPublication(base, acteur(paul), autre, { texte: 'Sans @[tous](tous)' }, maintenant)).rejects.toThrow(new DonneeInvalide(DEJA));
		// Le lendemain, l'ajout en modifiant compte pour ce jour-là.
		await modifierPublication(base, acteur(paul), autre, { texte: 'Sans @[tous](tous)' }, '2026-12-06T09:00');
		expect(await traces()).toHaveLength(2);
	});

	it('deux envois en même temps : un seul passe', async () => {
		const { base, paul, traces } = await jeu();
		const resultats = await Promise.allSettled([publier(base, base.photos, acteur(paul), 'vie', tous('Un'), maintenant), publier(base, base.photos, acteur(paul), 'vie', tous('Deux'), maintenant)]);
		expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect((resultats.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toEqual(new DonneeInvalide(DEJA));
		expect(await traces()).toHaveLength(1);
	});

	it('envoi fabriqué refusé à qui n’a pas le droit ; jamais le super administrateur', async () => {
		const { base, e2, bruno, traces } = await jeu();
		await expect(publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, tous(), maintenant)).rejects.toThrow(RefusDroit);
		const superAdmin: Acteur = { type: 'super', email: 'a@b.fr' };
		expect((await personnesDuMur(base, superAdmin, 'vie', aujourdhui)).tous).toBe(false);
		await expect(publier(base, base.photos, superAdmin, 'vie', tous(), maintenant)).rejects.toThrow(RefusDroit);
		expect(await traces()).toEqual([]);
	});

	it('le chef de centre et le rapporteur sur son comité : inchangés, sans limite ni trace', async () => {
		const { base, amicale, chef, rita, traces } = await jeu();
		for (const texte of ['Un', 'Deux']) {
			await publier(base, base.photos, acteur(chef), 'centre', tous(texte), maintenant);
			await publier(base, base.photos, acteur(rita), `comite:${amicale.id}`, tous(texte), maintenant);
		}
		expect((await personnesDuMur(base, acteur(chef), 'vie', aujourdhui)).tous).toBe(true);
		expect(await traces()).toEqual([]);
	});

	it('le rapporteur qui tient aussi le droit : sans limite sur son comité, compté ailleurs', async () => {
		const { base, amicale, paul, traces } = await jeu();
		const [rapporteur] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Rapporteur de comité'));
		await base.insert(attribution).values({ personneId: paul, responsabiliteId: rapporteur!.id, perimetreType: 'comite', perimetreId: amicale.id, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		await publier(base, base.photos, acteur(paul), `comite:${amicale.id}`, tous('Un'), maintenant);
		await publier(base, base.photos, acteur(paul), 'vie', tous('Deux'), maintenant);
		expect((await personnesDuMur(base, acteur(paul), `comite:${amicale.id}`, aujourdhui)).tous).toBe(true);
		expect((await personnesDuMur(base, acteur(paul), 'vie', aujourdhui)).tous).toBe(false);
		expect(await traces()).toHaveLength(1);
	});

	it('rôle tenu pour une équipe dont le titulaire n’est pas membre : pas de @tous, ni là ni sur son équipe', async () => {
		const { base, e1, marc, traces } = await jeu();
		expect((await personnesDuMur(base, acteur(marc), `equipe:${e1.id}`, aujourdhui)).tous).toBe(false);
		expect((await personnesDuMur(base, acteur(marc), 'vie', aujourdhui)).tous).toBe(false);
		await expect(publier(base, base.photos, acteur(marc), `equipe:${e1.id}`, tous(), maintenant)).rejects.toThrow(RefusDroit);
		expect(await traces()).toEqual([]);
	});

	it('une publication ou un commentaire supprimé ne rend pas le @tous du jour : les notifications sont parties', async () => {
		const { base, paul, traces } = await jeu();
		const id = await publier(base, base.photos, acteur(paul), 'vie', tous(), maintenant);
		await supprimerPublication(base, base.photos, acteur(paul), id, maintenant);
		await expect(publier(base, base.photos, acteur(paul), 'vie', tous(), maintenant)).rejects.toThrow(new DonneeInvalide(DEJA));
		expect(await traces()).toHaveLength(1);
		const autre = await publier(base, base.photos, acteur(paul), 'vie', { type: 'message', texte: 'Bonjour' }, '2026-12-06T09:00');
		const vu = await commenter(base, acteur(paul), autre, 'Vu @[tous](tous)', '2026-12-06T09:00');
		await supprimerCommentaire(base, acteur(paul), vu, '2026-12-06T09:05');
		await expect(commenter(base, acteur(paul), autre, 'Encore @[tous](tous)', '2026-12-06T09:10')).rejects.toThrow(new DonneeInvalide(DEJA));
		expect(await traces()).toHaveLength(2);
	});

	it('à l’écriture, la trace du jour se lit avec les agents : pas de requête de plus pour un @tous', async () => {
		const { base, paul, bruno } = await jeu();
		const mention = `@[Bruno Test](${bruno})`;
		let avant = base.requetes;
		await publier(base, base.photos, acteur(paul), 'vie', { type: 'message', texte: `Merci ${mention}` }, maintenant);
		const sans = base.requetes - avant;
		avant = base.requetes;
		await publier(base, base.photos, acteur(paul), 'vie', { type: 'message', texte: `Merci ${mention} @[tous](tous)` }, maintenant);
		expect(base.requetes - avant).toBe(sans);
	});

	it('limite : un échec d’écriture se dit « déjà prévenu » seulement si la trace du jour existe, quel que soit le texte de l’erreur', async () => {
		const { base, paul, lea } = await jeu();
		await base.insert(mentionTous).values({ personneId: paul, jour: aujourdhui, le: maintenant });
		await expect(avecLimiteTous(base, paul, maintenant, Promise.reject(new Error('D1_ERROR: constraint violation')))).rejects.toThrow(new DonneeInvalide(DEJA));
		const autre = new Error('Base indisponible');
		await expect(avecLimiteTous(base, lea, maintenant, Promise.reject(autre))).rejects.toBe(autre);
		await expect(avecLimiteTous(base, null, maintenant, Promise.reject(autre))).rejects.toBe(autre);
	});
});
