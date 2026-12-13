import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import centreExemple from '../../../../centres/exemple/centre.ts';
import { attribution, chargerJeuDeDepart, equipe, grade, personne, priseConnaissance, publier, publierAnnee, reglerRoulement, releve, reponseEvenement, responsabilite } from '@gyro-caserne/socle';
import { baseDeTest } from '@gyro-caserne/socle/base-de-test';
import { actions, load } from './+page.server';
import { aujourdhuiParis, maintenantParis, septJoursPlusTard } from '#lib/aujourdhui.ts';
import { requeteFormulaire, preparer } from './echanges/de-test.ts';
import { preparer as preparerAnnee } from './planning/de-test.ts';

// L'année en cours et la suivante : en fin d'année, la prochaine astreinte tombe en janvier.
async function preparerPlanning() {
	const jeu = await preparerAnnee();
	await reglerRoulement(jeu.base, jeu.chef, jeu.annee + 1, jeu.ids, maintenantParis());
	await publierAnnee(jeu.base, jeu.chef, jeu.annee + 1, maintenantParis());
	return jeu;
}

const datesSondage = (m: string) => ({ ouverture: m.slice(0, 16), cloture: septJoursPlusTard(m) });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const appeler = (locals: unknown, recherche = '') => (load as any)({ locals, url: new URL(`http://localhost/${recherche}`) });

async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [sap] = await base.select().from(grade).limit(1);
	const [p] = await base.insert(personne).values({ email: 'alice@exemple.fr', prenom: 'Alice', nom: 'N', gradeId: sap!.id, entreeCentre: '2020-01-01' }).returning();
	const nommer = async (nom: string, perimetre: { type: 'centre' | 'equipe'; id?: number }) => {
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, nom));
		await base.insert(attribution).values({ personneId: p!.id, responsabiliteId: r!.id, perimetreType: perimetre.type, perimetreId: perimetre.id ?? null, debut: '2020-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2020-01-01' });
		return r!.id;
	};
	return { base, alice: { type: 'personne' as const, id: p!.id }, nommer };
}

describe('load de /', () => {
	it('renvoie vers la connexion si personne n\'est connecté', async () => {
		const base = await baseDeTest();
		await expect(appeler({ acteur: null, base })).rejects.toMatchObject({ status: 303, location: '/connexion' });
	});

	it('une casquette inconnue ou non tenue dans l’adresse : retour à l’adresse sans elle', async () => {
		const { base, alice } = await jeu();
		await expect(appeler({ acteur: alice, base }, '?casquette=comite:999')).rejects.toMatchObject({ status: 303, location: '/' });
		await expect(appeler({ acteur: alice, base }, '?casquette=role:1&x=1')).rejects.toMatchObject({ status: 303, location: '/?x=1' });
		await expect(appeler({ acteur: alice, base }, '?casquette=astreinte')).resolves.toMatchObject({ choisie: 'astreinte' });
	});

	it('agent sans rôle : prénom et « Mon astreinte » seule', async () => {
		const { base, alice } = await jeu();
		expect(await appeler({ acteur: alice, base })).toEqual({
			prenom: 'Alice',
			casquettes: [{ id: 'astreinte', nom: 'Mon astreinte', icone: 'casque', compte: 0 }],
			choisie: 'astreinte',
			contenu: { type: 'astreinte' },
			aNePasManquer: { annonces: [], evenements: [], sondages: [], epinglees: [], nouveautes: [], remplacements: [], besoins: [] },
			anniversaire: null,
			monPalier: null,
			paliers: [],
			aujourdhui: aujourdhuiParis(),
			astreinte: null,
			priseOuverte: false,
			maintenant: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
			meteo: { meteo: null, vigilance: null }
		});
	});

	it('la météo du centre et la vigilance dès l’orange, lues dans les relevés', async () => {
		const { base, alice } = await jeu();
		const maintenant = maintenantParis().slice(0, 16);
		await base.insert(releve).values([
			{ cle: 'meteo', donnees: JSON.stringify({ temperature: 11.6, code: 80, rafales: 45 }), majLe: maintenant },
			{ cle: 'vigilance', donnees: JSON.stringify({ jours: [{ date: aujourdhuiParis(), niveau: 3, phenomenes: ['orages'] }], rouge: false }), majLe: maintenant }
		]);
		expect((await appeler({ acteur: alice, base })).meteo).toEqual({
			meteo: { ambiance: 'pluie', texte: '12 °C, averses, rafales 45 km/h', nuit: false },
			vigilance: { etat: 'ok', niveau: 3, lignes: ['Vigilance orange orages, aujourd’hui'], lieu: expect.any(String) }
		});
	});

	it('vigilance : relevé trop vieux (2 h) = indisponible ; aucun relevé = rien', async () => {
		const { base, alice } = await jeu();
		expect((await appeler({ acteur: alice, base })).meteo.vigilance).toBeNull();
		await base.insert(releve).values({ cle: 'vigilance', donnees: JSON.stringify({ jours: [{ date: aujourdhuiParis(), niveau: 1, phenomenes: [] }], rouge: false }), majLe: '2020-01-01T00:00' });
		expect((await appeler({ acteur: alice, base })).meteo.vigilance).toEqual({ etat: 'indisponible' });
	});

	it('planning publié : la carte astreinte de l’agent ; sans équipe, l’équipe de la semaine', async () => {
		const { base, alice, chef } = await preparerPlanning();
		const l = (acteur: unknown) => ({ base, basePhotos: base.photos, acteur });
		expect((await appeler(l(alice))).astreinte).toMatchObject({ mienne: true, equipe: { nom: 'Équipe 1' } });
		const deChef = (await appeler(l(chef))).astreinte;
		if (deChef) expect(deChef).toMatchObject({ mienne: false, enCours: true });
	});

	describe('le lien de prise de garde, avec une vraie astreinte', () => {
		afterEach(() => vi.useRealTimers());

		it('ouvert juste après la relève de sa semaine, fermé trois jours plus tard', async () => {
			const { base, alice } = await preparerPlanning();
			const l = { base, basePhotos: base.photos, acteur: alice };
			const { astreinte } = await appeler(l);
			// L'heure de Paris a une ou deux heures d'avance sur UTC : on reste dans les 24 h.
			vi.useFakeTimers({ toFake: ['Date'] });
			vi.setSystemTime(new Date(`${astreinte.debut}:00Z`));
			expect(await appeler(l)).toMatchObject({ astreinte: { debut: astreinte.debut }, priseOuverte: true });
			vi.setSystemTime(new Date(Date.parse(`${astreinte.debut}:00Z`) + 3 * 864e5));
			expect((await appeler(l)).priseOuverte).toBe(false);
		});
	});

	it('dit si c’est l’anniversaire de l’agent, pour la fête du jour', async () => {
		const { base, alice } = await jeu();
		await base.update(personne).set({ naissance: `1990${aujourdhuiParis().slice(4)}` }).where(eq(personne.id, alice.id));
		expect(await appeler({ acteur: alice, base })).toMatchObject({ anniversaire: { souhaitePar: [] }, aujourdhui: aujourdhuiParis() });
	});

	it('les paliers d’ancienneté du jour : le sien, et ceux des collègues à féliciter', async () => {
		const { base, alice } = await jeu();
		const jour = aujourdhuiParis();
		const [bruno] = await base.insert(personne).values({ email: 'bruno@exemple.fr', prenom: 'Bruno', nom: 'M', engagementSpv: `${Number(jour.slice(0, 4)) - 20}${jour.slice(4)}` }).returning();
		expect(await appeler({ acteur: alice, base })).toMatchObject({ monPalier: null, paliers: [{ id: bruno!.id, prenom: 'Bruno', nom: 'M', annees: 20, geste: 'feliciter' }] });
		expect(await appeler({ acteur: { type: 'personne', id: bruno!.id }, base })).toMatchObject({ monPalier: { annees: 20, feliciteePar: [] }, paliers: [] });
	});

	it('super administrateur : pas de prénom, « Le centre »', async () => {
		const { base } = await jeu();
		expect(await appeler({ acteur: { type: 'super', email: 'admin@exemple.fr' }, base })).toMatchObject({ prenom: null, choisie: 'centre', contenu: { type: 'centre' } });
	});

	it('super administrateur : aucune nouveauté des murs dans « À ne pas manquer » ; l’agent garde les siennes', async () => {
		const { base, alice } = await jeu();
		const [chef] = await base.insert(personne).values({ email: 'chef@exemple.fr', prenom: 'Chef', nom: 'C' }).returning();
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.systeme, 'chef_centre'));
		await base.insert(attribution).values({ personneId: chef!.id, responsabiliteId: r!.id, perimetreType: 'centre', perimetreId: null, debut: '2020-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2020-01-01' });
		await publier(base, base.photos, { type: 'personne', id: chef!.id }, 'centre', { type: 'message', texte: 'Du neuf' }, maintenantParis());
		expect((await appeler({ acteur: { type: 'super', email: 'admin@exemple.fr' }, base })).aNePasManquer.nouveautes).toEqual([]);
		expect((await appeler({ acteur: alice, base })).aNePasManquer.nouveautes).toEqual([expect.objectContaining({ cle: 'centre', nombre: 1 })]);
	});

	it('par défaut : la première casquette où quelque chose attend', async () => {
		const { base, alice, nommer } = await jeu();
		await nommer('Chef de centre', { type: 'centre' });
		expect(await appeler({ acteur: alice, base })).toMatchObject({ choisie: 'centre' });
	});

	it('par défaut, rien n’attend : la principale (chef de garde avant astreinte)', async () => {
		const { base, alice, nommer } = await jeu();
		const [equipe1] = await base.select().from(equipe).limit(1);
		await nommer('Chef de garde', { type: 'equipe', id: equipe1!.id });
		await nommer('Référent pharmacie', { type: 'centre' });
		expect(await appeler({ acteur: alice, base })).toMatchObject({ choisie: `equipe:${equipe1!.id}`, contenu: { type: 'equipe' } });
	});

	it('?casquette choisit parmi les casquettes tenues ; une autre ramène à l’adresse sans elle', async () => {
		const { base, alice, nommer } = await jeu();
		const pharmacie = await nommer('Référent pharmacie', { type: 'centre' });
		expect(await appeler({ acteur: alice, base }, `?casquette=role:${pharmacie}`)).toMatchObject({ choisie: `role:${pharmacie}`, contenu: { type: 'role', permet: ['Gérer le stock et la pharmacie.'] } });
		await expect(appeler({ acteur: alice, base }, '?casquette=centre')).rejects.toMatchObject({ status: 303, location: '/' });
	});

	it('chef de centre avec 150 agents : 50 requêtes au plus', async () => {
		const { base, alice, nommer } = await jeu();
		await nommer('Chef de centre', { type: 'centre' });
		for (let i = 0; i < 150; i++) await base.insert(personne).values({ email: `agent${i}@exemple.fr`, prenom: `Agent${i}`, nom: 'N' });
		const avant = base.requetes;
		expect(await appeler({ acteur: alice, base })).toMatchObject({ choisie: 'centre' });
		expect(base.requetes - avant).toBeLessThanOrEqual(50);
	});
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const geste = async (nom: string, locals: unknown, corps: [string, string][]) => (actions as any)[nom]({ locals, params: {}, url: new URL('http://localhost/'), request: await requeteFormulaire(corps) });

describe('« À ne pas manquer » sur l’accueil', () => {
	it('annonce à prendre en compte, événement et sondage ; « Pris connaissance » et réponse sur place', async () => {
		const { base, chef, alice } = await preparer();
		const maintenant = maintenantParis();
		const annonce = await publier(base, base.photos, chef, 'centre', { type: 'annonce', texte: 'Note de service', priseDeConnaissance: true }, maintenant);
		const evenement = await publier(base, base.photos, chef, 'centre', { type: 'evenement', texte: 'Manœuvre', evenement: { debut: '2099-01-01T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		const sondage = await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Repas ?', sondage: { question: 'Venez-vous ?', reponses: ['Oui', 'Non'], ...datesSondage(maintenant) } }, maintenant);
		const locals = { base, acteur: alice };
		const data = await appeler(locals);
		expect(data.aNePasManquer.annonces.map((a: { id: number }) => a.id)).toEqual([annonce]);
		expect(data.aNePasManquer.evenements).toMatchObject([{ id: evenement, reponse: null, demain: false }]);
		expect(data.aNePasManquer.sondages.map((a: { id: number }) => a.id)).toEqual([sondage]);
		// Les nouveautés portent la pastille de leur mur.
		expect(data.aNePasManquer.nouveautes).toEqual(
			expect.arrayContaining([
				{ cle: 'centre', nom: 'Le centre', nombre: 2, icone: 'maison', couleur: null, numero: null },
				{ cle: 'vie', nom: expect.any(String), nombre: 1, icone: 'ballon', couleur: null, numero: null }
			])
		);

		expect(await geste('repondre', locals, [['id', String(evenement)], ['reponse', 'present']])).toEqual({ cible: `publication:${evenement}`, succes: 'Réponse enregistrée : présent.' });
		expect(await base.select().from(reponseEvenement)).toMatchObject([{ publicationId: evenement, personneId: alice.id, reponse: 'present' }]);
		expect(await geste('prendreConnaissance', locals, [['id', String(annonce)]])).toEqual({ cible: `publication:${annonce}`, succes: 'Prise de connaissance enregistrée.' });
		expect(await base.select().from(priseConnaissance)).toMatchObject([{ publicationId: annonce, personneId: alice.id }]);

		const apres = await appeler(locals);
		expect(apres.aNePasManquer.annonces).toEqual([]);
		expect(apres.aNePasManquer.evenements).toMatchObject([{ id: evenement, reponse: 'present' }]);
	});

	it('gestes refusés : identifiant invalide, publication inconnue, non convoqué, mur illisible, sans connexion', async () => {
		const { base, chef, bruno, e1 } = await preparer();
		const evenement = await publier(base, base.photos, chef, `equipe:${e1.id}`, { type: 'evenement', texte: 'Réunion', evenement: { debut: '2099-01-01T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenantParis());
		const locals = { base, acteur: bruno };
		expect(await geste('repondre', locals, [['id', 'abc'], ['reponse', 'present']])).toMatchObject({ status: 400 });
		expect(await geste('repondre', locals, [['id', '9999'], ['reponse', 'present']])).toMatchObject({ status: 404 });
		expect(await geste('repondre', locals, [['id', String(evenement)], ['reponse', 'present']])).toMatchObject({ status: 403, data: { cible: `publication:${evenement}` } });
		const annonce = await publier(base, base.photos, chef, `equipe:${e1.id}`, { type: 'annonce', texte: 'Consigne', priseDeConnaissance: true }, maintenantParis());
		expect(await geste('prendreConnaissance', locals, [['id', String(annonce)]])).toMatchObject({ status: 403, data: { cible: `publication:${annonce}`, message: 'Vous n’avez pas le droit de faire cela.' } });
		expect(await base.select().from(priseConnaissance)).toEqual([]);
		await expect(geste('prendreConnaissance', { base, acteur: null }, [['id', String(evenement)]])).rejects.toMatchObject({ status: 303 });
		expect(await base.select().from(reponseEvenement)).toEqual([]);
	});
});
