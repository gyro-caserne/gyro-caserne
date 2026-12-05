import { describe, expect, it, vi } from 'vitest';
import centre from '$centre';
import { ajouterRessource, attribuer, deposerEcusson, chargerJeuDeDepart, reserver, comite, envoyer, avisNomination, journal, lirePublication, notifierPublication, personne, profil, publier, responsabilite, signaler, suiviDuCentre } from '@gyro-caserne/socle';
import { preparer } from './echanges/de-test.ts';
import { baseDeTest } from '@gyro-caserne/socle/base-de-test';
import { eq } from 'drizzle-orm';
import { aujourdhuiParis, maintenantParis } from '#lib/aujourdhui.ts';
import { load } from './+layout.server';

// Pour vérifier que la cloche compte les signalements sans les lire.
const socle = vi.hoisted(() => ({ signalements: undefined as unknown as ReturnType<typeof vi.fn> }));
vi.mock('@gyro-caserne/socle', async (importer) => {
	const vrai = await importer<typeof import('@gyro-caserne/socle')>();
	socle.signalements = vi.fn(vrai.signalements);
	return { ...vrai, signalements: socle.signalements };
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const appeler = (acteur: unknown, base: unknown = null, depends: (cle: string) => void = () => {}) => (load as any)({ depends, locals: { acteur, base, affichage: { niveau: 1, theme: 'clair' } } });
const super_ = { type: 'super', email: 'a@b.fr' } as const;

describe('load du layout', () => {
	it('distingue personne connectée, super administrateur et visiteur', async () => {
		const base = await baseDeTest();
		expect(await appeler({ type: 'personne', id: 1 }, base)).toMatchObject({ connecte: true, estPersonne: true });
		expect(await appeler(super_, base)).toMatchObject({ connecte: true, estPersonne: false });
		expect(await appeler(null)).toMatchObject({ connecte: false, estPersonne: false });
	});

	it('compte les remplacements de « Remplacements » (Moi, Planning) dans la même lecture que la cloche', async () => {
		const base = await baseDeTest();
		expect((await appeler({ type: 'personne', id: 1 }, base)).compteRemplacements).toEqual({ aRepondre: 0, aValider: 0 });
		expect((await appeler(null)).compteRemplacements).toEqual({ aRepondre: 0, aValider: 0 });
	});

	it('dit qui regarde, pour les fêtes déjà vues sur ce navigateur', async () => {
		const base = await baseDeTest();
		expect((await appeler({ type: 'personne', id: 7 }, base)).qui).toBe('p7');
		expect((await appeler(super_, base)).qui).toBe('super');
		expect((await appeler(null)).qui).toBe('');
	});

	it('propose « Réglages » au super administrateur, au référent technique et au chef de centre, pas aux autres', async () => {
		const base = await baseDeTest();
		await chargerJeuDeDepart(base, centre);
		const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
		const nouveau = async (email: string, nomResp?: string) => {
			const [p] = await base.insert(personne).values({ email, prenom: 'P', nom: 'N', profilId: agent!.id }).returning();
			if (nomResp) {
				const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, nomResp));
				await attribuer(base, super_, { personneId: p!.id, responsabiliteId: r!.id, perimetre: { type: 'centre' }, debut: '2026-01-01' }, aujourdhuiParis());
			}
			return { type: 'personne', id: p!.id };
		};
		expect((await appeler(super_, base)).peutReglages).toBe(true);
		expect((await appeler(await nouveau('r@x.fr', 'Référent technique'), base)).peutReglages).toBe(true);
		expect((await appeler(await nouveau('c@x.fr', 'Chef de centre'), base)).peutReglages).toBe(true);
		expect((await appeler(await nouveau('a@x.fr'), base)).peutReglages).toBe(false);
		expect((await appeler(null, base)).peutReglages).toBe(false);
	});

	it('propose « Nominations » à qui peut attribuer une responsabilité, pas aux autres', async () => {
		const base = await baseDeTest();
		await chargerJeuDeDepart(base, centre);
		const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
		const nouveau = async (email: string, nomResp?: string) => {
			const [p] = await base.insert(personne).values({ email, prenom: 'P', nom: 'N', profilId: agent!.id }).returning();
			if (nomResp) {
				const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, nomResp));
				await attribuer(base, super_, { personneId: p!.id, responsabiliteId: r!.id, perimetre: { type: 'centre' }, debut: '2026-01-01' }, aujourdhuiParis());
			}
			return { type: 'personne', id: p!.id };
		};
		expect((await appeler(super_, base)).peutNominations).toBe(true);
		expect((await appeler(await nouveau('c@x.fr', 'Chef de centre'), base)).peutNominations).toBe(true);
		expect((await appeler(await nouveau('a@x.fr'), base)).peutNominations).toBe(false);
		expect((await appeler(null, base)).peutNominations).toBe(false);

		// Rapporteur seul : il nomme dans son comité, donc il voit « Nominations ».
		const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
		const [rapporteur] = await base.insert(personne).values({ email: 'rap@x.fr', prenom: 'P', nom: 'N', profilId: agent!.id }).returning();
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Rapporteur de comité'));
		await attribuer(base, super_, { personneId: rapporteur!.id, responsabiliteId: r!.id, perimetre: { type: 'comite', id: amicale!.id }, debut: '2026-01-01' }, aujourdhuiParis());
		expect((await appeler({ type: 'personne', id: rapporteur!.id }, base)).peutNominations).toBe(true);
	});

	it('la cloche : les notifications non lues ; le visage de l’en-tête', async () => {
		const { base, chef, alice, e1 } = await preparer();
		const maintenant = maintenantParis();
		expect((await appeler(alice, base)).cloche).toBe(0);
		const id = await publier(base, base.photos, chef, 'centre', { type: 'annonce', texte: 'Note', priseDeConnaissance: true }, maintenant);
		await notifierPublication(base, id, maintenant);
		await notifierPublication(base, await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Repas' }, maintenant), maintenant);
		expect(await appeler(alice, base)).toMatchObject({ cloche: 2, visage: { prenom: 'Alice', nom: 'Test', couleur: e1.couleur } });
		// Consulter la publication la marque lue.
		await lirePublication(base, alice, id, maintenant);
		expect((await appeler(alice, base)).cloche).toBe(1);
		// Le super administrateur et le visiteur : ni nombre, ni visage.
		expect(await appeler(super_, base)).toMatchObject({ cloche: 0, visage: null });
		expect(await appeler(null, base)).toMatchObject({ cloche: 0, visage: null });
	});

	it('la cloche du chef : une seule de plus pour les nouveautés du suivi du centre, quel que soit leur nombre ; remise à zéro par la visite', async () => {
		const { base, chef, alice } = await preparer();
		const avant = (await appeler(chef, base)).cloche;
		const ligne = { quand: maintenantParis(), acteur: `personne:${alice.id}`, action: 'changer_statut', cibleType: 'personne', cibleId: alice.id };
		await base.insert(journal).values([ligne, ligne, ligne]);
		expect((await appeler(chef, base)).cloche).toBe(avant + 1);
		expect((await appeler(alice, base)).cloche).toBe(0);
		await suiviDuCentre(base, chef, aujourdhuiParis());
		expect((await appeler(chef, base)).cloche).toBe(avant);
	});

	it('l’écusson du centre : sa version, lue avec la cloche ; aucun pour le visiteur ou sans écusson', async () => {
		const { base, alice } = await preparer();
		expect((await appeler(alice, base)).ecusson).toBeNull();
		const o = new Uint8Array(100);
		o.set([0xff, 0xd8, 0xff, 0xe0]);
		const v = await deposerEcusson(base, base.photos, super_, { type: 'image/jpeg', donnees: o }, maintenantParis());
		expect((await appeler(alice, base)).ecusson).toBe(v);
		expect((await appeler(super_, base)).ecusson).toBe(v);
		expect((await appeler(null, base)).ecusson).toBeNull();
	});

	it('la cloche dépend de « app:cloche » : relue seule après une page qui marque des notifications lues', async () => {
		const depends = vi.fn();
		await appeler(null, null, depends);
		expect(depends).toHaveBeenCalledWith('app:cloche');
	});

	it('la cloche : les messages signalés, pour qui modère la messagerie (chef de centre, super administrateur) seulement', async () => {
		const { base, chef, alice, bruno } = await preparer();
		const m = await envoyer(base, base.photos, bruno, { personne: alice.id }, { texte: 'Texte grave' }, maintenantParis());
		await signaler(base, alice, m.message, maintenantParis());
		expect((await appeler(chef, base)).cloche).toBe(1);
		expect((await appeler(super_, base)).cloche).toBe(1);
		expect((await appeler(alice, base)).cloche).toBe(0);
		expect((await appeler(bruno, base)).cloche).toBe(0);
		// Un simple compte : les copies des messages signalés ne sont pas lues.
		expect(socle.signalements).not.toHaveBeenCalled();
	});

	it('la cloche : les demandes de réservation à trancher, pour qui gère la ressource', async () => {
		const { base, alice, chef } = await preparer();
		const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
		const [membre] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Membre de comité'));
		await attribuer(base, super_, { personneId: chef.id, responsabiliteId: membre!.id, perimetre: { type: 'comite', id: amicale!.id }, debut: '2026-01-01' }, aujourdhuiParis());
		const bancs = await ajouterRessource(base, chef, { nom: 'Bancs', stock: 12, icone: 'groupe', comiteId: amicale!.id }, maintenantParis());
		const demain = new Date(Date.parse(`${aujourdhuiParis()}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
		await reserver(base, alice, bancs, { debut: demain, fin: demain, quantite: 2 }, maintenantParis());
		// Sa nomination par le super administrateur n'est pas ce qu'on compte ici (suivi du centre, avis de nomination).
		await base.batch([base.delete(journal), base.delete(avisNomination)]);
		expect((await appeler(chef, base)).cloche).toBe(1);
		expect((await appeler(alice, base)).cloche).toBe(0);
	});

	it('la cloche ne fait jamais tomber la page : 0 si sa lecture échoue', async () => {
		const { base, alice, bruno } = await preparer();
		await envoyer(base, base.photos, bruno, { personne: alice.id }, { texte: 'Salut' }, maintenantParis());
		// Seule la lecture de l'en-tête (cloche, messages, visage, écusson) tombe en panne.
		const select = base.select.bind(base) as (champs?: object) => unknown;
		const enPanne = new Proxy(base, {
			get: (cible, cle) =>
				cle === 'select'
					? (champs?: object) => {
							if (champs && 'nonLus' in champs) throw new Error('D1 indisponible');
							return select(champs);
						}
					: Reflect.get(cible, cle)
		});
		const erreur = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await appeler(alice, enPanne)).toMatchObject({ connecte: true, cloche: 0, nonLus: 0, visage: null, ecusson: null });
		expect(erreur).toHaveBeenCalled();
		erreur.mockRestore();
	});

	// Le cadre de chaque page : les droits (3 requêtes), « est-il chef de centre ? », puis l'en-tête en une requête.
	it('pour un agent sans droit d’attribuer : 5 requêtes en tout', async () => {
		const { base, alice } = await preparer();
		const avant = base.requetes;
		await appeler(alice, base);
		expect(base.requetes - avant).toBe(5);
	});

	// Lu avec l'en-tête, sans requête de plus : la navigation d'une personne extérieure n'a pas Planning, et Caserne seulement si elle peut réserver.
	it('personne extérieure : dite, sans requête de plus ; Caserne pour la réserve citoyenne (qui réserve), pas pour un retraité', async () => {
		const base = await baseDeTest();
		await chargerJeuDeDepart(base, centre);
		const [reserve] = await base.select().from(profil).where(eq(profil.nom, 'Réserve citoyenne'));
		const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
		const [retraite] = await base.insert(profil).values({ nom: 'Retraité', typePersonne: 'exterieur', mursOuverts: '{"vie":"lecture"}' }).returning();
		const fiche = async (email: string, profilId: number) => ({ type: 'personne', id: (await base.insert(personne).values({ email, prenom: 'P', nom: 'N', profilId }).returning())[0]!.id });
		const rene = await fiche('rene@x.fr', retraite!.id);
		expect(await appeler(rene, base)).toMatchObject({ exterieur: true, caserne: false });
		expect(await appeler(await fiche('reserve@x.fr', reserve!.id), base)).toMatchObject({ exterieur: true, caserne: true });
		expect(await appeler(await fiche('agent@x.fr', agent!.id), base)).toMatchObject({ exterieur: false, caserne: true });
		expect(await appeler(super_, base)).toMatchObject({ exterieur: false, caserne: true });
		expect(await appeler(null)).toMatchObject({ exterieur: false });
		const avant = base.requetes;
		await appeler(rene, base);
		expect(base.requetes - avant).toBe(5);
	});

	it('compte les messages non lus pour la pastille d’Échanges ; 0 pour le super administrateur ou le visiteur', async () => {
		const { base, alice, bruno } = await preparer();
		await envoyer(base, base.photos, bruno, { personne: alice.id }, { texte: 'Salut' }, maintenantParis());
		expect((await appeler(alice, base)).nonLus).toBe(1);
		expect((await appeler(super_, base)).nonLus).toBe(0);
		expect((await appeler(null, base)).nonLus).toBe(0);
	});
});
