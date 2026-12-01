import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { ouvreQuiFaitQuoi, quiFaitQuoi } from '../src/qui-fait-quoi.ts';
import { attribution, comite, equipe, grade, personne, profil, profilDroit, responsabilite, ressource } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const aujourdhui = '2026-10-25';
const superAdmin: Acteur = { type: 'super', email: 'admin@exemple.fr' };
const acteur = (id: number): Acteur => ({ type: 'personne', id });

async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const profils = await base.select().from(profil);
	const responsabilites = await base.select().from(responsabilite);
	const role = (nom: string) => responsabilites.find((r) => r.nom === nom)!.id;
	const comites = await base.select().from(comite);
	const idComite = (nom: string) => comites.find((c) => c.nom === nom)!.id;
	const equipes = await base.select().from(equipe).orderBy(equipe.ordreRotation);

	const nouvelle = async (prenom: string, nom: string, options: { exterieur?: boolean; statut?: 'parti' } = {}) => {
		const [p] = await base
			.insert(personne)
			.values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom, profilId: profils.find((x) => x.typePersonne === (options.exterieur ? 'exterieur' : 'agent'))!.id, statut: options.statut ?? 'operationnel' })
			.returning();
		return p!.id;
	};
	const nommer = async (personneId: number, responsabiliteId: number, perimetre: { type: 'centre' | 'equipe' | 'comite'; id?: number }, dates: { debut?: string; fin?: string } = {}) => {
		await base.insert(attribution).values({ personneId, responsabiliteId, perimetreType: perimetre.type, perimetreId: perimetre.id ?? null, debut: dates.debut ?? '2026-01-01', fin: dates.fin ?? null, saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	};

	const chef = await nouvelle('Claire', 'Martin');
	await nommer(chef, role('Chef de centre'), { type: 'centre' });
	const alice = await nouvelle('Alice', 'Bernard');
	const bruno = await nouvelle('Bruno', 'Petit');
	const amicale = idComite('Amicale');
	await nommer(alice, role('Membre de comité'), { type: 'comite', id: amicale });
	await nommer(bruno, role('Rapporteur de comité'), { type: 'comite', id: amicale });
	await nommer(alice, role('Référent pharmacie'), { type: 'centre' });
	await nommer(bruno, role('Chef de garde'), { type: 'equipe', id: equipes[0]!.id });
	return { base, role, idComite, nouvelle, nommer, chef, alice, bruno, amicale, equipes };
}

describe('quiFaitQuoi', () => {
	it('les comités en cours, leurs membres et leur rôle dans le comité, le rapporteur d’abord', async () => {
		const { base, alice } = await jeu();
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui);
		expect(vue.comites.map((c) => c.nom)).toEqual(['Amicale', 'Comité du centre']);
		const [amicale, centre] = vue.comites;
		expect(amicale!.membres).toEqual([
			{ id: expect.any(Number), nom: 'Bruno Petit', grade: null, roles: ['Rapporteur'], ecrire: true },
			{ id: expect.any(Number), nom: 'Alice Bernard', grade: null, roles: ['Membre'], ecrire: false }
		]);
		expect(amicale!.icone).toBe('coeur');
		expect(centre!.membres).toEqual([]);
	});

	it('le lien vers le mur seulement pour qui le lit : ses membres, le chef, l’adjoint, le super administrateur', async () => {
		const { base, alice, chef, nouvelle, nommer, role } = await jeu();
		const mur = async (qui: Acteur) => Object.fromEntries((await quiFaitQuoi(base, qui, aujourdhui)).comites.map((c) => [c.nom, c.mur]));
		expect(await mur(acteur(alice))).toEqual({ Amicale: true, 'Comité du centre': false });
		expect(await mur(acteur(await nouvelle('Denis', 'Roux')))).toEqual({ Amicale: false, 'Comité du centre': false });
		expect(await mur(acteur(chef))).toEqual({ Amicale: true, 'Comité du centre': true });
		const adjoint = await nouvelle('Adèle', 'Adjointe');
		await nommer(adjoint, role('Chef de centre adjoint'), { type: 'centre' });
		expect(await mur(acteur(adjoint))).toEqual({ Amicale: true, 'Comité du centre': true });
		expect(await mur(superAdmin)).toEqual({ Amicale: true, 'Comité du centre': true });
	});

	it('un comité dissous n’y est plus ; un membre parti, une attribution finie ou à venir non plus', async () => {
		const { base, alice, amicale, role, nommer, nouvelle } = await jeu();
		await base.insert(comite).values({ nom: 'Ancien', theme: 'autre', dissousLe: '2026-02-01' });
		await nommer(await nouvelle('Paul', 'Parti', { statut: 'parti' }), role('Membre de comité'), { type: 'comite', id: amicale });
		await nommer(await nouvelle('Fini', 'Avant'), role('Membre de comité'), { type: 'comite', id: amicale }, { fin: '2026-03-01' });
		await nommer(await nouvelle('Futur', 'Après'), role('Membre de comité'), { type: 'comite', id: amicale }, { debut: '2027-01-01' });
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui);
		expect(vue.comites.map((c) => c.nom)).not.toContain('Ancien');
		expect(vue.comites.find((c) => c.nom === 'Amicale')!.membres.map((m) => m.nom)).toEqual(['Bruno Petit', 'Alice Bernard']);
	});

	it('le matériel du comité, seulement celui que l’acteur voit dans Réservations (il le gère ou peut le réserver)', async () => {
		const { base, alice, amicale, nouvelle, role } = await jeu();
		await base.insert(ressource).values([
			{ nom: 'Barnum', forme: 'jours', stock: 2, icone: 'outil', gereeParComiteId: amicale, creeLe: '2026-01-01T00:00' },
			{ nom: 'Plancha', forme: 'jours', stock: 1, icone: 'inconnue', gereeParComiteId: amicale, creeLe: '2026-01-01T00:00' },
			{ nom: 'Retiré', forme: 'jours', stock: 1, icone: 'outil', gereeParComiteId: amicale, creeLe: '2026-01-01T00:00', retireeLe: '2026-02-01' },
			{ nom: 'Défibrillateur', forme: 'jours', stock: 1, icone: 'croix', gereeParResponsabiliteId: role('Référent pharmacie'), creeLe: '2026-01-01T00:00' }
		]);
		const materiel = async (qui: Acteur) => (await quiFaitQuoi(base, qui, aujourdhui)).comites.map((c) => [c.nom, c.ressources.map((r) => r.nom)]);
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui);
		// Une icône inconnue retombe sur « outil », comme dans Réservations ; le matériel d'un rôle n'est pas celui d'un comité.
		expect(vue.comites.find((c) => c.nom === 'Amicale')!.ressources).toEqual([
			{ id: expect.any(Number), nom: 'Barnum', icone: 'outil' },
			{ id: expect.any(Number), nom: 'Plancha', icone: 'outil' }
		]);
		expect(await materiel(superAdmin)).toEqual([
			['Amicale', ['Barnum', 'Plancha']],
			['Comité du centre', []]
		]);
		// Sans le droit de réserver : rien, sauf pour un membre du comité (il gère son matériel).
		const denis = await nouvelle('Denis', 'Roux');
		const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
		await base.delete(profilDroit).where(eq(profilDroit.profilId, agent!.id));
		expect(await materiel(acteur(denis))).toEqual([
			['Amicale', []],
			['Comité du centre', []]
		]);
		expect((await materiel(acteur(alice)))[0]).toEqual(['Amicale', ['Barnum', 'Plancha']]);
	});

	it('le grade de chaque titulaire et membre (son libellé), lu dans le même envoi ; aucun s’il n’en a pas', async () => {
		const { base, alice, bruno, chef } = await jeu();
		const grades = await base.select().from(grade);
		await base.update(personne).set({ gradeId: grades.find((g) => g.code === 'Sgt')!.id }).where(eq(personne.id, bruno));
		await base.update(personne).set({ gradeId: grades.find((g) => g.code === 'Ltn')!.id }).where(eq(personne.id, chef));
		base.requetes = 0;
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui);
		expect(base.requetes).toBe(4);
		expect(vue.comites[0]!.membres.map((m) => [m.nom, m.grade])).toEqual([['Bruno Petit', 'Sergent'], ['Alice Bernard', null]]);
		expect(vue.commandement[0]!.titulaires).toMatchObject([{ nom: 'Claire Martin', grade: 'Lieutenant' }]);
		expect(vue.equipes[0]!.parEquipe[0]!.titulaires).toMatchObject([{ nom: 'Bruno Petit', grade: 'Sergent' }]);
	});

	it('les fonctions et les missions avec leurs titulaires, « personne » pour un rôle vide ; ni archivé ni rôle de comité', async () => {
		const { base, alice, nommer, nouvelle, role } = await jeu();
		const [ancien] = await base.insert(responsabilite).values({ nom: 'Référent ancien', nature: 'mission', typePerimetre: 'centre', archiveeLe: '2026-02-01' }).returning();
		await nommer(alice, ancien!.id, { type: 'centre' });
		// Ni suspendu, ni extérieur, ni attribution hors du type de périmètre de son rôle.
		const suspendu = await nouvelle('Sam', 'Suspendu');
		await base.update(personne).set({ statut: 'suspendu' }).where(eq(personne.id, suspendu));
		await nommer(suspendu, role('Référent pharmacie'), { type: 'centre' });
		await nommer(await nouvelle('Eve', 'Exterieure', { exterieur: true }), role('Référent pharmacie'), { type: 'centre' });
		await nommer(await nouvelle('Hors', 'Type'), role('Référent engins'), { type: 'equipe', id: 1 });
		await nommer(await nouvelle('Horsc', 'Comite'), role('Membre de comité'), { type: 'centre' });
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui);
		// Le référent technique est une mission, comme les autres référents ; le jeu de départ n'a plus d'autre fonction.
		expect(vue.fonctions).toEqual([]);
		expect(vue.missions.map((r) => [r.nom, r.titulaires.map((t) => t.nom)])).toEqual([
			['Référent engins', []],
			['Référent habillement', []],
			['Référent pharmacie', ['Alice Bernard']],
			['Référent technique', []]
		]);
		expect(vue.missions.find((r) => r.nom === 'Référent pharmacie')!.icone).toBe('croix');
		expect(vue.comites.flatMap((c) => c.membres.map((m) => m.nom))).not.toContain('Horsc Comite');
		expect(vue.commandement.map((r) => [r.nom, r.titulaires.map((t) => t.nom)])).toEqual([
			['Chef de centre', ['Claire Martin']],
			['Chef de centre adjoint', []]
		]);
	});

	it('les chefs de garde, par équipe active', async () => {
		const { base, alice, equipes } = await jeu();
		await base.update(equipe).set({ active: 0 }).where(eq(equipe.id, equipes.at(-1)!.id));
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui);
		expect(vue.equipes).toHaveLength(1);
		const [chefs] = vue.equipes;
		expect(chefs!).toMatchObject({ nom: 'Chef de garde', nature: 'fonction' });
		expect(chefs!.parEquipe[0]).toEqual({ equipeId: equipes[0]!.id, equipe: equipes[0]!.nom, titulaires: [{ id: expect.any(Number), nom: 'Bruno Petit', grade: null, ecrire: true }] });
		expect(chefs!.parEquipe.map((l) => l.equipe)).toEqual(equipes.slice(0, -1).map((e) => e.nom));
		expect(chefs!.parEquipe[1]!.titulaires).toEqual([]);
	});

	it('« Écrire » : vers chaque titulaire ou membre qui a la messagerie, jamais vers soi ; rien sans la messagerie', async () => {
		const { base, alice, bruno, chef, nouvelle, nommer, role } = await jeu();
		// Une personne dont le profil ne donne pas la messagerie.
		const [sans] = await base.insert(profil).values({ nom: 'Sans messagerie', typePersonne: 'agent' }).returning();
		const denis = await nouvelle('Denis', 'Roux');
		await base.update(personne).set({ profilId: sans!.id }).where(eq(personne.id, denis));
		await nommer(denis, role('Référent pharmacie'), { type: 'centre' });
		const ecrire = async (qui: Acteur) => {
			const vue = await quiFaitQuoi(base, qui, aujourdhui);
			return Object.fromEntries(
				[...vue.commandement, ...vue.fonctions, ...vue.missions].flatMap((r) => r.titulaires).concat(vue.comites.flatMap((c) => c.membres), vue.equipes.flatMap((e) => e.parEquipe.flatMap((l) => l.titulaires))).map((t) => [t.nom, t.ecrire])
			);
		};
		expect(await ecrire(acteur(alice))).toEqual({ 'Claire Martin': true, 'Alice Bernard': false, 'Denis Roux': false, 'Bruno Petit': true });
		expect((await ecrire(acteur(bruno)))['Alice Bernard']).toBe(true);
		// Sans la messagerie soi-même, ni pour le super administrateur : aucun « Écrire ».
		expect(Object.values(await ecrire(acteur(denis)))).not.toContain(true);
		expect(Object.values(await ecrire(superAdmin))).not.toContain(true);
		expect((await ecrire(acteur(chef)))['Claire Martin']).toBe(false);
	});

	it('réservée aux agents qui ont accès et au super administrateur', async () => {
		const { base, nouvelle, alice } = await jeu();
		expect(await ouvreQuiFaitQuoi(base, acteur(alice))).toBe(true);
		expect(await ouvreQuiFaitQuoi(base, superAdmin)).toBe(true);
		expect(await ouvreQuiFaitQuoi(base, acteur(await nouvelle('Ext', 'Rieur', { exterieur: true })))).toBe(false);
		expect(await ouvreQuiFaitQuoi(base, acteur(await nouvelle('Pa', 'Rti', { statut: 'parti' })))).toBe(false);
		await expect(quiFaitQuoi(base, acteur(await nouvelle('Reserve', 'Citoyenne', { exterieur: true })), aujourdhui)).rejects.toBeInstanceOf(RefusDroit);
		await expect(quiFaitQuoi(base, acteur(await nouvelle('Paul', 'Parti', { statut: 'parti' })), aujourdhui)).rejects.toBeInstanceOf(RefusDroit);
		await expect(quiFaitQuoi(base, superAdmin, aujourdhui)).resolves.toMatchObject({ comites: expect.any(Array) });
	});
});

describe('quiFaitQuoi, avec les gestes de qui nomme', () => {
	it('sans l’option, ni geste ni mandat : la page d’un agent ne change pas', async () => {
		const { base, chef } = await jeu();
		const vue = await quiFaitQuoi(base, acteur(chef), aujourdhui);
		expect(vue.gestes).toBeNull();
		expect(JSON.stringify(vue)).not.toMatch(/"mandat"|"nommer"|"postes"/);
	});

	it('le chef de centre : chaque poste qu’il nomme, ses mandats en cours et à venir, ce qui est à pourvoir', async () => {
		const { base, chef, alice, bruno, equipes, role, nommer, amicale } = await jeu();
		await nommer(alice, role('Référent engins'), { type: 'centre' }, { debut: '2026-12-01' });
		await base.insert(responsabilite).values({ nom: 'Référent sécurité', nature: 'fonction', typePerimetre: 'centre' });
		const vue = await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true });
		expect(vue.fonctions.find((r) => r.nom === 'Référent sécurité')!.nommer).toEqual({ aPourvoir: true, unique: true });
		// Le chef de centre n'est nommé que par un super administrateur : pas de geste sur sa ligne.
		const [chefCentre, adjoint] = vue.commandement;
		expect(chefCentre!.nommer).toBeUndefined();
		expect(chefCentre!.titulaires[0]!.mandat).toBeUndefined();
		expect(adjoint!.nommer).toEqual({ aPourvoir: true, unique: true });
		const [chefsDeGarde] = vue.equipes;
		expect(chefsDeGarde!.parEquipe[0]).toMatchObject({ equipeId: equipes[0]!.id, nommer: { aPourvoir: false }, titulaires: [{ nom: 'Bruno Petit', mandat: { id: expect.any(Number), debut: '2026-01-01', fin: null } }] });
		expect(chefsDeGarde!.parEquipe[1]).toMatchObject({ nommer: { aPourvoir: true }, titulaires: [] });
		// Une mission vide n'est pas à pourvoir ; un mandat à venir compte comme tenu.
		const engins = vue.missions.find((r) => r.nom === 'Référent engins')!;
		expect(engins).toMatchObject({ nommer: { aPourvoir: false }, titulaires: [{ nom: 'Alice Bernard', mandat: { debut: '2026-12-01' } }] });
		expect(vue.missions.find((r) => r.nom === 'Référent habillement')!.nommer).toEqual({ aPourvoir: false, unique: false });
		expect(vue.missions.find((r) => r.nom === 'Référent technique')!.nommer).toEqual({ aPourvoir: false, unique: false });
		// Un titulaire unique : une fonction, ou un rôle qui donne le droit de nommer (le rapporteur). Les autres en acceptent plusieurs.
		expect(chefsDeGarde!.parEquipe[0]!.nommer!.unique).toBe(true);
		expect(vue.comites.find((c) => c.id === amicale)!.postes!.map((p) => [p.nom, p.nommer.unique])).toEqual([
			['Rapporteur', true],
			['Membre', false]
		]);
		// Les rôles de comité, poste par poste dans chaque comité, le rapporteur d'abord.
		const carte = vue.comites.find((c) => c.id === amicale)!;
		expect(carte.postes!.map((p) => [p.nom, p.titulaires.map((t) => t.nom)])).toEqual([
			['Rapporteur', ['Bruno Petit']],
			['Membre', ['Alice Bernard']]
		]);
		// Les agents à nommer : nom et équipe, dans l'ordre des noms.
		expect(vue.gestes!.agents.find((a) => a.id === bruno)).toEqual({ id: bruno, nom: 'Bruno Petit', equipeId: null, equipe: null, exterieur: false });
		expect(vue.gestes!.agents.map((a) => a.nom)).toEqual([...vue.gestes!.agents.map((a) => a.nom)].sort((x, y) => x.split(' ')[1]!.localeCompare(y.split(' ')[1]!, 'fr') || x.localeCompare(y, 'fr')));
	});

	it('le rapporteur de l’amicale : les gestes de son comité seulement', async () => {
		const { base, bruno, amicale } = await jeu();
		const vue = await quiFaitQuoi(base, acteur(bruno), aujourdhui, { gestes: true });
		expect(vue.commandement.every((r) => r.nommer === undefined)).toBe(true);
		expect(vue.equipes.flatMap((r) => r.parEquipe).every((l) => l.nommer === undefined)).toBe(true);
		expect([...vue.fonctions, ...vue.missions].every((r) => r.nommer === undefined && r.titulaires.every((t) => t.mandat === undefined))).toBe(true);
		expect(vue.comites.find((c) => c.id === amicale)!.postes!.length).toBeGreaterThan(0);
		expect(vue.comites.find((c) => c.id !== amicale)!.postes).toEqual([]);
	});

	it('un agent qui ne nomme rien : aucun geste, et aucune requête de plus', async () => {
		const { base, alice } = await jeu();
		const avant = base.requetes;
		await quiFaitQuoi(base, acteur(alice), aujourdhui);
		const sans = base.requetes - avant;
		const vue = await quiFaitQuoi(base, acteur(alice), aujourdhui, { gestes: true });
		expect(vue.gestes).toBeNull();
		expect(base.requetes - avant - sans).toBeLessThanOrEqual(sans);
	});

	it('pour qui nomme, les gestes viennent du même envoi : aucune requête de plus', async () => {
		const { base, chef } = await jeu();
		await quiFaitQuoi(base, acteur(chef), aujourdhui);
		const avant = base.requetes;
		await quiFaitQuoi(base, acteur(chef), aujourdhui);
		const sans = base.requetes - avant;
		await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true });
		expect(base.requetes - avant - sans).toBe(sans);
	});

	it('un mandat tenu par un suspendu ou un extérieur se voit sur son poste ; les extérieurs se nomment aussi, pas un parti', async () => {
		const { base, chef, role, nouvelle, nommer } = await jeu();
		const sam = await nouvelle('Sam', 'Suspendu');
		await base.update(personne).set({ statut: 'suspendu' }).where(eq(personne.id, sam));
		await nommer(sam, role('Référent technique'), { type: 'centre' });
		const eve = await nouvelle('Eve', 'Exterieure', { exterieur: true });
		const paul = await nouvelle('Paul', 'Parti', { statut: 'parti' });
		const vue = await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true });
		expect(vue.missions.find((r) => r.nom === 'Référent technique')).toMatchObject({ nommer: { aPourvoir: false }, titulaires: [{ nom: 'Sam Suspendu', mandat: { id: expect.any(Number) } }] });
		expect(vue.gestes!.agents.find((a) => a.id === eve)).toMatchObject({ exterieur: true });
		expect(vue.gestes!.agents.find((a) => a.id === sam)).toBeDefined();
		expect(vue.gestes!.agents.find((a) => a.id === paul)).toBeUndefined();
		// La page d'un agent ne change pas : le suspendu n'y est pas titulaire.
		expect((await quiFaitQuoi(base, acteur(chef), aujourdhui)).missions.find((r) => r.nom === 'Référent technique')!.titulaires).toEqual([]);
	});

	it('l’adjoint nomme les rôles du centre, ni le chef de centre ni un adjoint ; le super administrateur nomme tout', async () => {
		const { base, role, nouvelle, nommer } = await jeu();
		const antoine = await nouvelle('Antoine', 'Adjoint');
		await nommer(antoine, role('Chef de centre adjoint'), { type: 'centre' });
		const vue = await quiFaitQuoi(base, acteur(antoine), aujourdhui, { gestes: true });
		expect(vue.commandement.map((r) => r.nommer)).toEqual([undefined, undefined]);
		expect(vue.missions.find((r) => r.nom === 'Référent engins')!.nommer).toBeDefined();
		const duSuper = await quiFaitQuoi(base, superAdmin, aujourdhui, { gestes: true });
		expect(duSuper.commandement.every((r) => r.nommer)).toBe(true);
		expect(duSuper.comites.every((c) => (c.postes ?? []).length > 0)).toBe(true);
	});

	it('un rôle nommé par un comité : seul le rapporteur de ce comité y a ses gestes', async () => {
		const { base, bruno, alice, amicale, nommer, role } = await jeu();
		const [sport] = await base.insert(responsabilite).values({ nom: 'Référent sport', nature: 'mission', typePerimetre: 'centre', comiteAttributeurId: amicale }).returning();
		const duRapporteur = await quiFaitQuoi(base, acteur(bruno), aujourdhui, { gestes: true });
		expect(duRapporteur.missions.find((r) => r.id === sport!.id)!.nommer).toEqual({ aPourvoir: false, unique: false });
		expect(duRapporteur.missions.find((r) => r.nom === 'Référent engins')!.nommer).toBeUndefined();
		await nommer(alice, role('Rapporteur de comité'), { type: 'comite', id: (await base.insert(comite).values({ nom: 'Autre', theme: 'x' }).returning())[0]!.id });
		const dAilleurs = await quiFaitQuoi(base, acteur(alice), aujourdhui, { gestes: true });
		expect(dAilleurs.missions.find((r) => r.id === sport!.id)!.nommer).toBeUndefined();
	});

	it('sans rôle de comité actif, le dit à qui nomme, et seulement à lui', async () => {
		const { base, chef, alice, role } = await jeu();
		expect((await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true })).sansRoleDeComite).toBe(false);
		await base.update(responsabilite).set({ archiveeLe: '2026-10-01' }).where(eq(responsabilite.typePerimetre, 'comite'));
		const vue = await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true });
		expect(vue.sansRoleDeComite).toBe(true);
		expect(vue.comites.every((c) => c.postes!.length === 0)).toBe(true);
		expect((await quiFaitQuoi(base, acteur(chef), aujourdhui)).sansRoleDeComite).toBe(false);
		expect((await quiFaitQuoi(base, acteur(alice), aujourdhui)).sansRoleDeComite).toBe(false);
		// Un rôle de comité restauré : la ligne disparaît.
		await base.update(responsabilite).set({ archiveeLe: null }).where(eq(responsabilite.id, role('Membre de comité')));
		expect((await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true })).sansRoleDeComite).toBe(false);
	});

	it('sans rôle de comité mais sans comité en cours non plus : rien à dire', async () => {
		const { base, chef } = await jeu();
		await base.update(responsabilite).set({ archiveeLe: '2026-10-01' }).where(eq(responsabilite.typePerimetre, 'comite'));
		await base.update(comite).set({ dissousLe: '2026-10-01' });
		const vue = await quiFaitQuoi(base, acteur(chef), aujourdhui, { gestes: true });
		expect(vue.comites).toEqual([]);
		expect(vue.sansRoleDeComite).toBe(false);
	});
});
