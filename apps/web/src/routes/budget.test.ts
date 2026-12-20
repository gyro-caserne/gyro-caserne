import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import centre from '$centre';
import { ancienneteDuMatin, journal, affectationEquipe, engin, typeEngin, ajouterRessource, pourDemander, attribution, chargerJeuDeDepart, semaineChangee, comite, periodeParDefaut, plageEte, reglerEte, enregistrerManoeuvre, equipe, preparerAnnee, publierAnnee, reglerRoulement, reserver, ressource, commentaire, creerGroupe, envoyer, message, notification, personne, prendreConnaissance, profil, publication, publier, responsabilite, responsabiliteDroit, signaler } from '@gyro-caserne/socle';
import { baseDeTest } from '@gyro-caserne/socle/base-de-test';
import { aujourdhuiParis, maintenantParis, septJoursPlusTard } from '#lib/aujourdhui.ts';
import { jpeg, requeteFormulaire } from './echanges/de-test.ts';
import { envoyerApres } from '#lib/server/envoi-push.ts';
import { load as racine } from './+layout.server';
import { actions as actionsAccueil, load as accueil } from './+page.server';
import { actions as actionsNotifications, load as notifications } from './notifications/+page.server';
import { load as echanges } from './echanges/+layout.server';
import { actions as actionsEchanges } from './echanges/+page.server';
import { load as messages } from './echanges/messages/+page.server';
import { load as layoutMessages } from './echanges/messages/+layout.server';
import { GET as personnesAMentionner } from './echanges/[mur]/personnes/+server';
import { GET as pastille } from './echanges/messages/pastille/+server';
import { load as nouveauMessage } from './echanges/messages/nouveau/+page.server';
import { actions as actionsConversation, load as conversationOuverte } from './echanges/messages/[id]/+page.server';
import { GET as suite } from './echanges/messages/[id]/suite/+server';
import { actions as actionsGroupe, load as nouveauGroupe } from './echanges/messages/nouveau/groupe/+page.server';
import { actions as actionsInfos, load as infos } from './echanges/messages/[id]/infos/+page.server';
import { actions as actionsMur, load as mur } from './echanges/[mur]/+page.server';
import { actions as actionsPublier, load as pagePublier } from './echanges/publier/+page.server';
import { actions as actionsPublication, load as publicationSeule } from './echanges/[mur]/[id]/+page.server';
import { load as listeAgents } from './agents/+layout.server';
import { actions as actionsFiche, load as fiche } from './agents/[id]/+page.server';
import { load as caserne } from './caserne/+page.server';
import { actions as actionsComites, load as comites } from './comites/+page.server';
import { load as moi } from './moi/+page.server';
import { load as reglages } from './reglages/+layout.server';
import { load as pageReglages } from './reglages/+page.server';
import { load as role } from './reglages/roles/[id]/+page.server';
import { load as reservations } from './reservations/+page.server';
import { load as ressourcePage } from './reservations/[id]/+page.server';
import { actions as actionsReserver, load as pageReserver } from './reservations/[id]/reserver/+page.server';
import { actions as actionsMiennes, load as miennes } from './reservations/miennes/+page.server';
import { actions as actionsAValider, load as pageAValider } from './reservations/a-valider/+page.server';
import { load as pageMateriel } from './reservations/materiel/+page.server';
import { load as planning } from './planning/+page.server';
import { load as imprimerAnnee } from './planning/imprimer/+page.server';
import { actions as actionsPreparer, load as preparer } from './planning/preparer/+page.server';
import { load as pageManoeuvre } from './planning/preparer/manoeuvre/+page.server';
import { actions as actionsRemplacements, load as remplacements } from './remplacements/+page.server';
import { actions as actionsDemandeRemplacement, load as demandeRemplacementPage } from './remplacements/[id]/+page.server';
import { actions as actionsDemander, load as pageDemander } from './remplacements/demander/+page.server';
import { load as pageEchangeManoeuvre } from './remplacements/manoeuvre/+page.server';
import { load as pageCourt } from './remplacements/court/+page.server';
import { actions as actionsCreneau, load as pageCreneau } from './remplacements/creneau/+page.server';
import { load as pageRejoindre } from './remplacements/rejoindre/+page.server';
import { load as reglagesAptitudes } from './reglages/aptitudes/+page.server';
import { load as eteDeLAnnee } from './planning/ete/+layout.server';
import { actions as actionsEte, load as pageEte } from './planning/ete/+page.server';
import { load as mesVacancesPage } from './moi/vacances/+page.server';
import { load as reglagesArmement } from './reglages/armement/+page.server';
import { actions as actionsAnciennete, load as reglagesAnciennete } from './reglages/anciennete/+page.server';
import { GET as donneesPlanning } from './planning/preparer/fichier/donnees/+server';
import { POST as apercuPlanning } from './planning/preparer/fichier/apercu/+server';
import { POST as appliquerPlanning } from './planning/preparer/fichier/appliquer/+server';
import { load as pageEngins } from './engins/+page.server';
import { load as pageEngin } from './engins/[id]/+page.server';
import { actions as actionsPrise, load as pagePrise } from './engins/[id]/prise/+page.server';
import { load as pageReleve } from './engins/prise/+page.server';
import { actions as actionsFicheEngin, load as pageFicheEngin } from './engins/fiches/[id]/+page.server';
import { GET as donneesFiches } from './engins/fiches/fichier/donnees/+server';
import { POST as apercuFiches } from './engins/fiches/fichier/apercu/+server';
import { POST as appliquerFiches } from './engins/fiches/fichier/appliquer/+server';
import { load as pageAnomalies } from './engins/anomalies/+page.server';
import { actions as actionsSignaler } from './engins/anomalies/signaler/+page.server';
import { actions as actionsAnomalie, load as pageAnomalie } from './engins/anomalies/[id]/+page.server';
import { load as entreeHabillement } from './habillement/+page.server';
import { load as ancienneDemande } from './habillement/[id]/+page.server';
import { load as pageSuivi } from './suivi/+page.server';
import { actions as actionsDemandes, load as pageDemandes } from './demandes/+page.server';
import { actions as actionsDemandeRef, load as pageDemandeRef } from './demandes/[id]/+page.server';
import { load as pageRole } from './demandes/role/[id]/+page.server';

const datesSondage = (m: string) => ({ ouverture: m.slice(0, 16), cloture: septJoursPlusTard(m) });

// D1 gratuit : 50 requêtes par appel du Worker. 45 au plus pour les pages, la session des hooks en prend quelques-unes.
const BUDGET = 45;

// Chef de centre et 150 agents.
async function centreDe150() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centre);
	const [p] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const [chef] = await base.insert(personne).values({ email: 'chef@exemple.fr', prenom: 'Chef', nom: 'Test', profilId: p!.id }).returning();
	const [r] = await base.select().from(responsabilite).where(eq(responsabilite.systeme, 'chef_centre'));
	await base.insert(attribution).values({ personneId: chef!.id, responsabiliteId: r!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	for (let i = 0; i < 150; i++) await base.insert(personne).values({ email: `agent${i}@exemple.fr`, prenom: `Agent${i}`, nom: 'Test', profilId: p!.id });
	const [agent] = await base.select().from(personne).where(eq(personne.email, 'agent0@exemple.fr'));
	// Ce qui part en arrière-plan (les notifications, puis leur envoi au téléphone, comme dans les hooks) compte dans la même requête du Worker.
	const taches: Promise<unknown>[] = [];
	const locals = { base, basePhotos: base.photos, acteur: { type: 'personne' as const, id: chef!.id }, superAdmins: [], affichage: {}, enArrierePlan: (p: Promise<unknown>) => taches.push(p) };
	const compter = async (etapes: () => Promise<unknown>) => {
		const avant = base.requetes;
		base.misEnFile = false;
		await etapes();
		await envoyerApres(base, null, taches.splice(0), () => base.misEnFile === true);
		return base.requetes - avant;
	};
	return { base, locals, agent: agent!, compter };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// Le chef de centre et 300 publications sur « Le centre », dont 12 épinglées.
async function centreDe300Publications() {
	const c = await centreDe150();
	const lignes = Array.from({ length: 300 }, (_, i) => ({ mur: 'centre', auteur: `personne:${c.locals.acteur.id}`, type: 'message' as const, texte: `Publication ${i}`, creeLe: '2026-10-01T10:00:00', epinglee: i < 12 ? 1 : 0 }));
	for (let i = 0; i < lignes.length; i += 50) await c.base.insert(publication).values(lignes.slice(i, i + 50));
	return c;
}

// Le mur « Le centre » tel que SvelteKit le charge : la racine, la liste, puis le mur.
async function pageDuMur(locals: unknown) {
	const url = new URL('http://localhost/echanges/centre');
	await (racine as any)({ depends: () => {}, locals });
	await (echanges as any)({ locals, url });
	return (mur as any)({ locals, params: { mur: 'centre' }, url });
}

describe('budget de requêtes, chef de centre avec 150 agents', () => {
	it('/agents/[id] : layouts et fiche', async () => {
		const { locals, agent, compter } = await centreDe150();
		const url = new URL(`http://localhost/agents/${agent.id}`);
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (listeAgents as any)({ locals, url });
			await (fiche as any)({ locals, params: { id: String(agent.id) } });
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/agents/[id]?/fiche : action puis rechargement', async () => {
		const { locals, agent, compter } = await centreDe150();
		const url = new URL(`http://localhost/agents/${agent.id}`);
		const params = { id: String(agent.id) };
		const request = new Request('http://localhost', { method: 'POST', body: new URLSearchParams({ nom: 'Nouveau' }) });
		const n = await compter(async () => {
			expect(await (actionsFiche.fiche as any)({ locals, params, request })).toMatchObject({ succes: true });
			await (racine as any)({ depends: () => {}, locals });
			await (listeAgents as any)({ locals, url });
			await (fiche as any)({ locals, params });
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/reglages/roles/[id]', async () => {
		const { base, locals, compter } = await centreDe150();
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Référent engins'));
		const n = await compter(async () => {
			const r1 = await (racine as any)({ depends: () => {}, locals });
			const r2 = await (reglages as any)({ locals });
			await (role as any)({ locals, params: { id: String(r!.id) }, parent: async () => ({ ...r1, ...r2 }), url: new URL(`http://localhost/reglages/roles/${r!.id}`) });
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/reglages : la liste et la jauge des photos', async () => {
		const { locals, compter } = await centreDe150();
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			// SvelteKit charge la liste une fois et la passe à la page (parent).
			const liste = await (reglages as any)({ locals });
			const data = await (pageReglages as any)({ locals, parent: async () => liste });
			expect(data.photos).toMatchObject({ octets: 0 });
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/caserne : l’effectif et ce qui est à pourvoir', async () => {
		const { locals, compter } = await centreDe150();
		const n = await compter(async () => {
			const r = await (racine as any)({ depends: () => {}, locals });
			const data = await (caserne as any)({ locals, parent: async () => r });
			expect(data.agents).toBe(151);
			expect(data.aPourvoir).toBeGreaterThan(0);
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/comites : les comités et les rôles, pour le chef et pour un agent', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
		const [membre] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Membre de comité'));
		const agents = await base.select().from(personne);
		for (const p of agents.slice(0, 40)) await base.insert(attribution).values({ personneId: p.id, responsabiliteId: membre!.id, perimetreType: 'comite', perimetreId: amicale!.id, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		for (const acteur of [locals.acteur, { type: 'personne' as const, id: agent.id }]) {
			const ici = { ...locals, acteur };
			const n = await compter(async () => {
				const r = await (racine as any)({ depends: () => {}, locals: ici });
				const data = await (comites as any)({ locals: ici, parent: async () => r });
				expect(data.comites.find((c: { nom: string }) => c.nom === 'Amicale').membres).toHaveLength(40);
			});
			expect(n).toBeLessThanOrEqual(BUDGET);
		}
	});

	it('/comites, pour le chef : nommer, remplacer, finir, chaque fois avec le rechargement', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const [cg] = await base.select().from(responsabilite).where(eq(responsabilite.systeme, 'chef_equipe'));
		const [e] = await base.select().from(equipe).orderBy(equipe.ordreRotation);
		const autres = (await base.select().from(personne)).slice(10, 12);
		const page = async () => {
			const r = await (racine as any)({ depends: () => {}, locals });
			return (comites as any)({ locals, parent: async () => r });
		};
		const geste = async (nom: string, corps: Record<string, string>) => (actionsComites[nom] as any)({ locals, request: new Request('http://localhost', { method: 'POST', body: new URLSearchParams(corps) }) });
		expect(await compter(page)).toBeLessThanOrEqual(BUDGET);
		const n = await compter(async () => {
			expect(await geste('nommer', { poste: 'x', responsabiliteId: String(cg!.id), perimetre: String(e!.id), personneId: String(agent.id), debut: '2026-01-02' })).toMatchObject({ succes: expect.any(String) });
			await page();
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
		const [mandat] = await base.select().from(attribution).where(eq(attribution.personneId, agent.id));
		const m = await compter(async () => {
			expect(await geste('remplacer', { attributionId: String(mandat!.id), personneId: String(autres[0]!.id), debut: aujourdhuiParis() })).toMatchObject({ succes: expect.any(String) });
			await page();
		});
		expect(m).toBeLessThanOrEqual(BUDGET);
		const f = await compter(async () => {
			expect(await geste('finir', { attributionId: String(mandat!.id), fin: '2026-01-03', confirmation: 'oui' })).toMatchObject({ succes: expect.any(String) });
			await page();
		});
		expect(f).toBeLessThanOrEqual(BUDGET);
	});

	it('/planning/ete : tout un été proposé pour 150 agents ; proposer, ajuster, publier ; Mes vacances, armement', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const ids = (await base.select().from(equipe)).map((e) => e.id);
		const annee = Number(maintenantParis().slice(0, 4)) + 1;
		const m = maintenantParis();
		await reglerRoulement(base, locals.acteur, annee, ids, m);
		await reglerEte(base, locals.acteur, annee, periodeParDefaut(annee, centre.astreinte), m, centre.astreinte);
		const url = new URL(`http://localhost/planning/ete?annee=${annee}`);
		for (const nom of ['proposer', 'publier'] as const) {
			const n = await compter(async () => {
				expect(await (actionsEte as any)[nom]({ locals, url, request: await requeteFormulaire([]) })).toMatchObject({ succes: expect.any(String) });
				await (racine as any)({ depends: () => {}, locals });
				await (eteDeLAnnee as any)({ locals, url });
				await (pageEte as any)({ locals, url });
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
			// Proposé, pas encore publié : l'accueil du chef compte les plages à revoir.
			if (nom === 'proposer') {
				const accueilChef = await compter(async () => {
					await (racine as any)({ depends: () => {}, locals });
					const data = await (accueil as any)({ locals, url: new URL('http://localhost/?casquette=centre') });
					expect(data.contenu.aDecider[0].texte).toMatch(new RegExp(`^Été ${annee} : \\d+ plages à revoir$`));
				});
				expect(accueilChef, 'accueil, été à revoir').toBeLessThanOrEqual(BUDGET);
			}
		}
		// Le fichier du planning, onglet Été compris : exporter, prévisualiser, appliquer.
		const corps = async () => {
			const d = await (await (donneesPlanning as any)({ locals, url: new URL(`http://localhost/planning/preparer/fichier/donnees?annee=${annee}`) })).json();
			const feuilles = Object.fromEntries(d.feuilles.map((f: { nom: string; lignes: string[][] }) => [f.nom, f.lignes.map((cellules, i) => ({ numero: i + 2, cellules }))]));
			const entetes = Object.fromEntries(d.feuilles.map((f: { nom: string; entetes: string[] }) => [f.nom, f.entetes]));
			return JSON.stringify({ annee, lu: { feuilles, entetes } });
		};
		const poster = (route: unknown, texte: string) => (route as any)({ locals: { ...locals, enArrierePlan: () => {} }, request: new Request('http://x', { method: 'POST', body: texte, headers: { 'content-type': 'application/json' } }) });
		let texte = '';
		expect(await compter(async () => { texte = await corps(); }), 'exporter').toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { expect((await poster(apercuPlanning, texte)).status).toBe(200); }), 'aperçu').toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { expect((await poster(appliquerPlanning, texte)).status).toBe(200); }), 'appliquer').toBeLessThanOrEqual(BUDGET);
		const [premiere] = await base.select().from(plageEte).orderBy(plageEte.debut);
		const ouverte = new URL(`${url}&plage=${premiere!.debut}`);
		const n = await compter(async () => {
			expect(await (actionsEte as any).ajuster({ locals, url: ouverte, request: await requeteFormulaire([['debut', premiere!.debut], ['personne', String(agent.id)], ['present', 'oui']]) })).toMatchObject({ succes: expect.any(String) });
			await (racine as any)({ depends: () => {}, locals });
			await (eteDeLAnnee as any)({ locals, url: ouverte });
			expect((await (pageEte as any)({ locals, url: ouverte })).detail).not.toBeNull();
		});
		expect(n, 'ajuster').toBeLessThanOrEqual(BUDGET);
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals: deLAgent }); await (mesVacancesPage as any)({ locals: deLAgent }); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await (reglagesArmement as any)({ locals, url: new URL('http://localhost/reglages/armement?engin=FPT') }); })).toBeLessThanOrEqual(BUDGET);
		expect(base.parametresMax).toBeLessThanOrEqual(100);
	});

	it('/planning et /planning/preparer : une année publiée, 20 manœuvres, 30 semaines changées ; chaque action', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const equipes = await base.select().from(equipe);
		const ids = equipes.map((e) => e.id);
		const annee = Number(maintenantParis().slice(0, 4));
		const m = maintenantParis();
		for (const a of [annee, annee + 1]) await reglerRoulement(base, locals.acteur, a, ids, m);
		// L'année suivante aussi : en fin d'année, la prochaine astreinte de l'agent tombe en janvier.
		for (const a of [annee, annee + 1]) await publierAnnee(base, locals.acteur, a, m);
		const semaines = (await preparerAnnee(base, locals.acteur, annee, m, centre.astreinte)).semaines;
		// Écrites telles quelles : une année publiée refuse de changer ses semaines passées.
		await base.insert(semaineChangee).values(semaines.slice(0, 30).map((s) => ({ debut: s.debut, equipeId: ids[0]! })));
		for (let i = 0; i < 20; i++) await enregistrerManoeuvre(base, locals.acteur, { debut: `${annee + 1}-0${(i % 9) + 1}-1${i % 9}T08:30`, theme: `M${i}`, lieu: 'Caserne', convoques: 'tous', petitDejeuner: true }, m);
		await base.insert(affectationEquipe).values({ personneId: agent.id, equipeId: ids[1]!, debut: '2020-01-01' });
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		for (const l of [locals, deLAgent]) {
			const n = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals: l });
				expect((await (planning as any)({ locals: l, url: new URL('http://localhost/planning'), cookies: { get: () => undefined } })).planning.publiee).toBe(true);
			});
			expect(n).toBeLessThanOrEqual(BUDGET);
			// La page à imprimer : la même lecture que la vue Année.
			const imprimer = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals: l });
				expect((await (imprimerAnnee as any)({ locals: l, url: new URL(`http://localhost/planning/imprimer?annee=${annee}`) })).semaines.length).toBeGreaterThan(50);
			});
			expect(imprimer, 'imprimer').toBeLessThanOrEqual(BUDGET);
		}
		// L'accueil avec la carte astreinte : l'agent et le chef de centre.
		for (const l of [locals, deLAgent]) {
			const n = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals: l });
				const { astreinte } = await (accueil as any)({ locals: l, url: new URL('http://localhost/') });
				// Le chef, sans équipe, n'a pas de carte entre deux semaines (le jour de la relève, en journée) : seul l'agent en a toujours une.
				if (l === deLAgent) expect(astreinte).not.toBeNull();
			});
			expect(n, 'accueil').toBeLessThanOrEqual(BUDGET);
		}
		const url = new URL(`http://localhost/planning/preparer?annee=${annee}`);
		const page = () => (preparer as any)({ locals, url });
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await page(); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await (pageManoeuvre as any)({ locals, url: new URL('http://localhost/planning/preparer/manoeuvre?id=1') }); })).toBeLessThanOrEqual(BUDGET);
		// Les semaines à venir (les commencées ne changent plus) : chacune prévient deux équipes.
		const semainesForm = semaines.filter((s) => s.debut > m.slice(0, 10)).map((s): [string, string] => [`semaine-${s.debut}`, String(ids[2])]);
		for (const [nom, corps] of [['semaines', semainesForm], ['roulement', ids.map((id): [string, string] => ['ordre', String(id)])]] as const) {
			const n = await compter(async () => {
				expect(await (actionsPreparer as any)[nom]({ locals, url, request: await requeteFormulaire(corps as [string, string][]) })).toMatchObject({ succes: expect.any(String) });
				await (racine as any)({ depends: () => {}, locals });
				await page();
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
		}
		// La proposition de l'année d'après (20 manœuvres de l'année précédente, 150 agents) : le panneau, puis l'acceptation.
		const urlProposition = new URL(`http://localhost/planning/preparer?annee=${annee + 2}&proposition=1`);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); expect((await (preparer as any)({ locals, url: urlProposition })).proposition.manoeuvres.length).toBeGreaterThan(0); }), 'proposition').toBeLessThanOrEqual(BUDGET);
		const accepter = await compter(async () => {
			expect(await (actionsPreparer as any).proposition({ locals, url: urlProposition, request: await requeteFormulaire([]) })).toMatchObject({ succes: expect.any(String) });
			await (racine as any)({ depends: () => {}, locals });
			await page();
		});
		expect(accepter, 'accepter la proposition').toBeLessThanOrEqual(BUDGET);
	});

	it('/engins, un engin, l’éditeur de fiche (un geste) et le fichier des fiches (aperçu, application) : 12 engins', async () => {
		const { base, locals, compter } = await centreDe150();
		const [vsav] = await base.select().from(typeEngin).where(eq(typeEngin.nom, 'VSAV'));
		for (let i = 1; i <= 12; i++) await base.insert(engin).values({ nom: `VSAV ${i}`, typeId: vsav!.id, creeLe: '2026-11-01T10:00' });
		const corpsJson = (corps: unknown) => new Request('http://x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			expect((await (pageEngins as any)({ locals })).engins).toHaveLength(12);
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await (pageEngin as any)({ locals, params: { id: '1' } }); })).toBeLessThanOrEqual(BUDGET);
		const url = new URL(`http://x/engins/fiches/${vsav!.id}`);
		const geste = await compter(async () => {
			await (actionsFicheEngin.geste as any)({ locals, params: { id: String(vsav!.id) }, request: await requeteFormulaire([['quoi', 'ajouter_zone'], ['nom', 'Toit']]) });
			await (racine as any)({ depends: () => {}, locals });
			await (pageFicheEngin as any)({ locals, params: { id: String(vsav!.id) }, url });
		});
		expect(geste).toBeLessThanOrEqual(BUDGET);
		const donnees = await (await (donneesFiches as any)({ locals })).json();
		const lu = { feuilles: Object.fromEntries(donnees.feuilles.map((f: { nom: string; lignes: string[][] }) => [f.nom, f.lignes.slice(1).map((cellules, i) => ({ numero: i + 2, cellules }))])) };
		expect(await compter(async () => { expect((await (apercuFiches as any)({ locals, request: corpsJson(lu) })).status).toBe(200); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { expect((await (appliquerFiches as any)({ locals, request: corpsJson(lu) })).status).toBe(200); })).toBeLessThanOrEqual(BUDGET);
	});

	it('prise de garde : la relève, la prise d’un engin, premier geste, un geste, valider (12 engins, 150 agents)', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const [vsav] = await base.select().from(typeEngin).where(eq(typeEngin.nom, 'VSAV'));
		for (let i = 1; i <= 12; i++) await base.insert(engin).values({ nom: `VSAV ${i}`, typeId: vsav!.id, creeLe: '2026-11-01T10:00' });
		const params = { id: '1' };
		const page = async () => {
			await (racine as any)({ depends: () => {}, locals });
			return (pagePrise as any)({ locals, params });
		};
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await (pageReleve as any)({ locals }); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(page)).toBeLessThanOrEqual(BUDGET);
		const lue = await (pagePrise as any)({ locals, params });
		// Le premier « Tout est complet » commence la prise.
		expect(await compter(async () => { await (actionsPrise.geste as any)({ locals, params, request: await requeteFormulaire([['prise', ''], ['quoi', 'zone'], ['zone', String(lue.zones[0].ref)], ['vue', '1']]) }); await page(); })).toBeLessThanOrEqual(BUDGET);
		const vue = await (pagePrise as any)({ locals, params });
		const id = String(vue.prise.id);
		const zones = vue.zones as { ref: number; elements: { ref: number }[] }[];
		expect(await compter(async () => {
			await (actionsPrise.geste as any)({ locals, params, request: await requeteFormulaire([['prise', id], ['quoi', 'ecart'], ['element', String(zones[0]!.elements[0]!.ref)], ['genre', 'abime'], ['photo', jpeg()]]) });
			await page();
		})).toBeLessThanOrEqual(BUDGET);
		for (const z of zones) await (actionsPrise.geste as any)({ locals, params, request: await requeteFormulaire([['prise', id], ['quoi', 'zone'], ['zone', String(z.ref)], ['vue', '1']]) });
		expect(await compter(async () => {
			await (actionsPrise.valider as any)({ locals, params, request: await requeteFormulaire([['prise', id]]) }).catch((r: { status?: number }) => expect(r.status).toBe(303));
			await page();
			await (pageEngin as any)({ locals, params });
		})).toBeLessThanOrEqual(BUDGET);
		// Validée : les participants modifiés, la demande, la réouverture, chacun suivi de la page.
		const moi = String(locals.acteur.id);
		expect(await compter(async () => { expect(await (actionsPrise.participants as any)({ locals, params, request: await requeteFormulaire([['prise', id], ['participant', moi], ['participant', String(agent.id)]]) })).toMatchObject({ succes: expect.any(String) }); await page(); })).toBeLessThanOrEqual(BUDGET);
		// La demande vient d'un agent participant ; le chef de centre est prévenu.
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		expect(await compter(async () => { expect(await (actionsPrise.demanderReouverture as any)({ locals: deLAgent, params, request: await requeteFormulaire([['prise', id], ['motif', 'Radio']]) })).toMatchObject({ succes: expect.any(String) }); await page(); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => {
			await (actionsPrise.rouvrir as any)({ locals, params, request: await requeteFormulaire([['prise', id], ['motif', 'Radio'], ['confirmation', 'oui']]) }).catch((r: { status?: number }) => expect(r.status).toBe(303));
			await page();
		})).toBeLessThanOrEqual(BUDGET);
		expect((await page()).prise.etat).toBe('en_cours');
	});

	it('anomalies : la liste (40 anomalies, 12 engins), signaler, une anomalie, un geste, l’Accueil du chef (150 agents)', async () => {
		const { base, locals, compter } = await centreDe150();
		const [vsav] = await base.select().from(typeEngin).where(eq(typeEngin.nom, 'VSAV'));
		for (let i = 1; i <= 12; i++) await base.insert(engin).values({ nom: `VSAV ${i}`, typeId: vsav!.id, creeLe: '2026-11-01T10:00' });
		const signaler = async () => (actionsSignaler.default as any)({ locals, request: await requeteFormulaire([['engin', '1'], ['libelle', 'Phare HS'], ['genre', 'abime'], ['photo', jpeg()]]) }).catch((r: { status?: number; location?: string }) => r);
		for (let i = 0; i < 39; i++) await signaler();
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); expect((await (pageAnomalies as any)({ locals, url: new URL('http://x/engins/anomalies') })).ouvertes).toHaveLength(39); })).toBeLessThanOrEqual(BUDGET);
		let fin: { location?: string } = {};
		expect(await compter(async () => { fin = await signaler(); })).toBeLessThanOrEqual(BUDGET);
		const params = { id: fin.location!.match(/\d+/)![0] };
		const page = async () => { await (racine as any)({ depends: () => {}, locals }); await (pageAnomalie as any)({ locals, params, url: new URL('http://x/') }); };
		expect(await compter(page)).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { expect(await (actionsAnomalie.default as any)({ locals, params, request: await requeteFormulaire([['quoi', 'indisponible']]) })).toMatchObject({ succes: expect.any(String) }); await page(); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await (accueil as any)({ locals, url: new URL('http://x/') }); await (pageEngin as any)({ locals, params: { id: '1' } }); })).toBeLessThanOrEqual(BUDGET);
	});

	it('habillement : l’ancienne entrée et une ancienne adresse de demande, une requête chacune', async () => {
		const { locals, agent, compter } = await centreDe150();
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		const vers = (p: Promise<unknown>) => p.catch((r: { location?: string }) => r.location);
		expect(await compter(async () => expect(await vers((entreeHabillement as any)({ locals: deLAgent }))).toMatch(/^\/demandes\?role=\d+$/))).toBe(1);
		expect(await compter(async () => expect(await vers((ancienneDemande as any)({ locals: deLAgent, params: { id: '3' } }))).toBe('/demandes'))).toBe(1);
	});

	it('demandes aux référents : demander (150 agents), la page (30), une demande (40 lignes au fil), un geste, la liste du rôle (180), l’Accueil du référent et du chef', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const [pharmacie] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Référent pharmacie'));
		const [referent] = await base.select().from(personne).where(eq(personne.email, 'agent1@exemple.fr'));
		await base.insert(attribution).values({ personneId: referent!.id, responsabiliteId: pharmacie!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		const duReferent = { ...locals, acteur: { type: 'personne' as const, id: referent!.id } };
		const demander = async (l: unknown, texte: string) => (actionsDemandes.default as any)({ locals: l, request: await requeteFormulaire([['role', String(pharmacie!.id)], ['texte', texte]]), url: new URL('http://x/demandes') }).catch((r: { location?: string }) => r);
		for (let i = 0; i < 29; i++) await demander(deLAgent, `Compresses ${i}`);
		let fin: { location?: string } = {};
		expect(await compter(async () => { fin = await demander(deLAgent, 'Sérum physiologique'); })).toBeLessThanOrEqual(BUDGET);
		const params = { id: fin.location!.match(/\d+/)![0] };
		const geste = async (l: unknown, champs: [string, string][]) => (actionsDemandeRef.default as any)({ locals: l, params, request: await requeteFormulaire(champs) });
		await geste(duReferent, [['quoi', 'prendre']]);
		for (let i = 0; i < 20; i++) {
			await geste(duReferent, [['quoi', 'question'], ['texte', `Question ${i}`]]);
			await geste(deLAgent, [['quoi', 'repondre'], ['texte', `Réponse ${i}`]]);
		}
		const autres = (await base.select({ id: personne.id }).from(personne)).filter((p) => p.id !== agent.id && p.id !== locals.acteur.id && p.id !== referent!.id);
		for (const p of autres) await demander({ ...locals, acteur: { type: 'personne', id: p.id } }, 'Gants nitrile');
		const url = new URL('http://x/demandes');
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals: deLAgent }); expect((await (pageDemandes as any)({ locals: deLAgent, url })).enCours).toHaveLength(30); })).toBeLessThanOrEqual(BUDGET);
		const page = async (l: unknown) => { await (racine as any)({ depends: () => {}, locals: l }); expect((await (pageDemandeRef as any)({ locals: l, params, url: new URL('http://x/') })).demande.fil.length).toBeGreaterThanOrEqual(41); };
		expect(await compter(() => page(deLAgent))).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { expect(await geste(duReferent, [['quoi', 'avancer'], ['vers', 'faite'], ['texte', '']])).toMatchObject({ succes: expect.any(String) }); await page(duReferent); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals: duReferent }); expect((await (pageRole as any)({ locals: duReferent, params: { id: String(pharmacie!.id) } })).enCours.length).toBeGreaterThan(100); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals: duReferent }); await (accueil as any)({ locals: duReferent, url: new URL(`http://x/?casquette=role:${pharmacie!.id}`) }); })).toBeLessThanOrEqual(BUDGET);
		expect(await compter(async () => { await (racine as any)({ depends: () => {}, locals }); await (accueil as any)({ locals, url: new URL('http://x/') }); })).toBeLessThanOrEqual(BUDGET);
	});

	it('/moi : la carte d’identité', async () => {
		const { locals, compter } = await centreDe150();
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			expect((await (moi as any)({ locals })).identite).toMatchObject({ prenom: 'Chef' });
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/ (accueil), « À ne pas manquer » rempli ; puis chaque geste et le rechargement ; /notifications', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const maintenant = maintenantParis();
		const ids: number[] = [];
		for (let i = 0; i < 20; i++) ids.push(await publier(base, base.photos, locals.acteur, 'centre', { type: 'annonce', texte: `Note ${i}`, priseDeConnaissance: true }, maintenant));
		for (let i = 0; i < 10; i++) ids.push(await publier(base, base.photos, locals.acteur, 'vie', { type: 'evenement', texte: `Repas ${i}`, evenement: { debut: `2099-01-${String(i + 1).padStart(2, '0')}T19:00`, lieu: 'Caserne', convoques: 'tous' }, sondage: { question: 'Petit déjeuner ?', reponses: ['Oui', 'Non'], ...datesSondage(maintenant) } }, maintenant));
		await base.update(publication).set({ epinglee: 1 });
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		const url = new URL('http://localhost/');
		for (const l of [locals, deLAgent]) {
			const n = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals: l });
				await (accueil as any)({ locals: l, url });
			});
			expect(n).toBeLessThanOrEqual(BUDGET);
		}
		const gestes: [string, [string, string][]][] = [
			['prendreConnaissance', [['id', String(ids[0])]]],
			['repondre', [['id', String(ids[20])], ['reponse', 'present']]]
		];
		for (const [nom, champs] of gestes) {
			const n = await compter(async () => {
				expect(await (actionsAccueil as any)[nom]({ locals: deLAgent, params: {}, url, request: await requeteFormulaire(champs) })).toMatchObject({ succes: expect.any(String) });
				await (racine as any)({ depends: () => {}, locals: deLAgent });
				const data = await (accueil as any)({ locals: deLAgent, url });
				expect(data.aNePasManquer.annonces).toHaveLength(19);
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
		}
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals: deLAgent });
			await (notifications as any)({ locals: deLAgent, url: new URL('http://localhost/notifications') });
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/notifications du chef de centre : 30 messages signalés ; retirer et classer, puis le rechargement', async () => {
		const { base, locals, compter } = await centreDe150();
		const autres = await base.select({ id: personne.id }).from(personne).limit(31);
		const ids = autres.map((p) => p.id).filter((id) => id !== locals.acteur.id).slice(0, 30);
		for (const [i, id] of ids.entries()) {
			const auteur = ids[(i + 1) % ids.length]!;
			const { message: m } = await envoyer(base, base.photos, { type: 'personne', id: auteur }, { personne: id }, { texte: `Grave ${i}` }, maintenantParis());
			await signaler(base, { type: 'personne', id }, m, maintenantParis());
		}
		// La racine, sur chaque page : la cloche n'y ajoute qu'un compte, sans lire les 30 copies.
		expect(await compter(() => (racine as any)({ depends: () => {}, locals }))).toBeLessThanOrEqual(11);
		let liste: { id: number }[] = [];
		const page = await compter(async () => {
			expect((await (racine as any)({ depends: () => {}, locals })).cloche).toBe(30);
			liste = (await (notifications as any)({ locals, url: new URL('http://localhost/notifications') })).signalements;
		});
		expect(liste).toHaveLength(30);
		expect(page).toBeLessThanOrEqual(BUDGET);
		for (const [nom, s] of [['retirer', liste[0]!], ['classer', liste[1]!]] as const) {
			const n = await compter(async () => {
				expect(await (actionsNotifications as any)[nom]({ locals, request: await requeteFormulaire([['id', String(s.id)]]) })).toMatchObject({ succes: expect.any(String) });
				await (racine as any)({ depends: () => {}, locals });
				await (notifications as any)({ locals, url: new URL('http://localhost/notifications') });
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
		}
	});

	it('/echanges : la liste rangée en sections', async () => {
		const { base, locals, compter } = await centreDe150();
		const lignes = Array.from({ length: 100 }, (_, i) => ({ mur: i % 2 ? 'centre' : 'vie', auteur: 'personne:2', type: 'message' as const, texte: `Publication ${i}`, creeLe: '2026-10-01T10:00:00' }));
		await base.insert(publication).values(lignes.slice(0, 50));
		await base.insert(publication).values(lignes.slice(50));
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			const data = await (echanges as any)({ locals, url: new URL('http://localhost/echanges') });
			expect(data.sections.centre.derniere).not.toBeNull();
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/echanges?/souhaiter : 30 anniversaires du jour, un souhait puis la liste rechargée', async () => {
		const { base, locals, compter } = await centreDe150();
		const fetes = (await base.select({ id: personne.id }).from(personne)).slice(1, 31).map((p) => p.id);
		for (const id of fetes) await base.update(personne).set({ naissance: `1990-${aujourdhuiParis().slice(5)}` }).where(eq(personne.id, id));
		const request = new Request('http://localhost/echanges?/souhaiter', { method: 'POST', body: new URLSearchParams({ id: String(fetes[0]), retour: '/echanges' }) });
		const n = await compter(async () => {
			await expect((actionsEchanges.souhaiter as any)({ locals, request })).rejects.toMatchObject({ status: 303 });
			await (racine as any)({ depends: () => {}, locals });
			const data = await (echanges as any)({ locals, url: new URL('http://localhost/echanges') });
			expect(data.aujourdhui.anniversaires).toHaveLength(30);
			expect(data.aujourdhui.anniversaires.find((a: { id: number }) => a.id === fetes[0]).geste).toBe('souhaite');
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('ancienneté : 30 paliers du jour ; Féliciter puis l’accueil et Échanges rechargés ; le réglage des paliers ; le réveil', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const jour = aujourdhuiParis();
		const fetes = (await base.select({ id: personne.id }).from(personne)).slice(1, 31).map((p) => p.id);
		for (const id of fetes) await base.update(personne).set({ engagementSpv: `${Number(jour.slice(0, 4)) - 10}${jour.slice(4)}`, entreeCentre: '2018-01-01' }).where(eq(personne.id, id));
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		const cible = fetes.find((id) => id !== agent.id)!;
		const request = new Request('http://localhost/echanges?/feliciter', { method: 'POST', body: new URLSearchParams({ id: String(cible), retour: '/' }) });
		const n = await compter(async () => {
			await expect((actionsEchanges.feliciter as any)({ locals: deLAgent, request })).rejects.toMatchObject({ status: 303 });
			await (racine as any)({ depends: () => {}, locals: deLAgent });
			const data = await (accueil as any)({ locals: deLAgent, url: new URL('http://localhost/') });
			expect(data.paliers.find((p: { id: number }) => p.id === cible).geste).toBe('felicite');
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
		const e = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals: deLAgent });
			expect((await (echanges as any)({ locals: deLAgent, url: new URL('http://localhost/echanges') })).aujourdhui.paliers.length).toBeGreaterThanOrEqual(29);
		});
		expect(e).toBeLessThanOrEqual(BUDGET);
		const r = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (reglagesAnciennete as any)({ locals });
			await (actionsAnciennete.enregistrer as any)({ locals, request: new Request('http://localhost/reglages/anciennete?/enregistrer', { method: 'POST', body: new URLSearchParams([['palier', '10'], ['palier', '20']]) }) });
			await (reglagesAnciennete as any)({ locals });
		});
		expect(r).toBeLessThanOrEqual(BUDGET);
		expect(await compter(() => ancienneteDuMatin(base, `${jour}T08:00`))).toBeLessThanOrEqual(3);
	});

	it('/echanges/[mur] : 300 publications', async () => {
		const { locals, compter } = await centreDe300Publications();
		const n = await compter(async () => {
			const data = await pageDuMur(locals);
			expect(data.publications).toHaveLength(20);
			expect(data.epinglees).toHaveLength(10);
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
	});

	it('/echanges/[mur] : une manœuvre du planning ne coûte pas de requête de plus', async () => {
		const { base, locals, compter } = await centreDe300Publications();
		const sans = await compter(() => pageDuMur(locals));
		await base.insert(publication).values({ mur: 'centre', auteur: 'planning', type: 'evenement', texte: 'Manœuvre Incendie', creeLe: '2026-10-02T06:00', debut: '2099-01-03T08:30', fin: '2099-01-03T12:00', lieu: 'Caserne', convoques: '"tous"' });
		let suivre = false;
		const avec = await compter(async () => {
			suivre = (await pageDuMur(locals)).publications[0].droits.suivre;
		});
		expect(suivre).toBe(true);
		expect(avec).toBe(sans);
	});

	it('/echanges/publier : la page, puis une publication avec 4 photos et le mur rechargé', async () => {
		const { locals, compter } = await centreDe300Publications();
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			const data = await (pagePublier as any)({ locals, url: new URL('http://localhost/echanges/publier?mur=centre') });
			expect(data.choisi).toBe('centre');
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
		const photos = Array.from({ length: 4 }, (_, i): [string, File] => ['photos', jpeg(200 * 1024, `p${i}.jpg`)]);
		const request = await requeteFormulaire([['mur', 'centre'], ['type', 'message'], ['texte', 'Nouvelle'], ...photos]);
		const n2 = await compter(async () => {
			await expect((actionsPublier.publier as any)({ locals, params: {}, url: new URL('http://localhost/echanges/publier'), request })).rejects.toMatchObject({ status: 303 });
			await pageDuMur(locals);
		});
		expect(n2).toBeLessThanOrEqual(BUDGET);
	});

	it('/echanges/publier : au nom d’un comité, la page, la publication et Vie du centre rechargé', async () => {
		const { base, locals, compter } = await centreDe300Publications();
		const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Rapporteur de comité'));
		await base.insert(attribution).values({ personneId: locals.acteur.id, responsabiliteId: r!.id, perimetreType: 'comite', perimetreId: amicale!.id, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			const data = await (pagePublier as any)({ locals, url: new URL('http://localhost/echanges/publier?mur=vie') });
			expect(data.auNomDe).toEqual([{ id: amicale!.id, nom: 'Amicale' }]);
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
		const request = await requeteFormulaire([['mur', 'vie'], ['type', 'message'], ['texte', 'Repas'], ['auNomDe', String(amicale!.id)]]);
		const n2 = await compter(async () => {
			await expect((actionsPublier.publier as any)({ locals, params: {}, url: new URL('http://localhost/echanges/publier'), request })).rejects.toMatchObject({ status: 303 });
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url: new URL('http://localhost/echanges/vie') });
			const data = await (mur as any)({ locals, params: { mur: 'vie' }, url: new URL('http://localhost/echanges/vie') });
			expect(data.publications[0].comite).toEqual({ nom: 'Amicale', icone: 'coeur' });
		});
		expect(n2).toBeLessThanOrEqual(BUDGET);
	});

	it('/echanges/[mur]/[id] : annonce suivie, 50 commentaires ; chaque geste puis le rechargement', async () => {
		const { base, locals, compter } = await centreDe150();
		const maintenant = maintenantParis();
		const annonce = await publier(base, base.photos, locals.acteur, 'centre', { type: 'annonce', texte: 'Note', priseDeConnaissance: true, sondage: { question: 'Lu ?', reponses: ['Oui', 'Non'], ...datesSondage(maintenant) } }, maintenant);
		const evenement = await publier(base, base.photos, locals.acteur, 'centre', { type: 'evenement', texte: 'Manœuvre', evenement: { debut: '2099-01-01T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		const agents = await base.select({ id: personne.id }).from(personne);
		for (const a of agents.slice(0, 100)) await prendreConnaissance(base, { type: 'personne', id: a.id }, annonce, maintenant);
		await base.insert(commentaire).values(Array.from({ length: 50 }, (_, i) => ({ publicationId: annonce, auteur: `personne:${agents[i]!.id}`, texte: `Commentaire ${i}`, creeLe: maintenant })));
		const params = (id: number) => ({ mur: 'centre', id: String(id) });
		const page = async (id: number) => {
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url: new URL('http://localhost/echanges/centre') });
			return (publicationSeule as any)({ locals, params: params(id) });
		};
		for (const id of [annonce, evenement]) {
			const n = await compter(async () => {
				const data = await page(id);
				expect(data.suivi).not.toBeNull();
			});
			expect(n).toBeLessThanOrEqual(BUDGET);
		}
		const [dernier] = await base.select({ id: commentaire.id }).from(commentaire).orderBy(commentaire.id).limit(1);
		const gestes: [string, number, [string, string][]][] = [
			['commenter', annonce, [['texte', 'Vu']]],
			['supprimerCommentaire', annonce, [['commentaire', String(dernier!.id)]]],
			['aimer', annonce, [['oui', '1']]],
			['voter', annonce, [['reponse', '0']]],
			['prendreConnaissance', annonce, []],
			['fermerCommentaires', annonce, [['oui', '1']]],
			['repondre', evenement, [['reponse', 'present']]]
		];
		const url = new URL('http://localhost/echanges/centre');
		for (const [nom, id, champs] of gestes) {
			// Depuis la page de la publication, puis depuis le mur.
			const n = await compter(async () => {
				const r = await (actionsPublication as any)[nom]({ locals, params: params(id), request: await requeteFormulaire([['id', String(id)], ...champs]) });
				expect(r, nom).toMatchObject({ succes: expect.any(String) });
				await page(id);
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
			const n2 = await compter(async () => {
				await (actionsMur as any)[nom]({ locals, params: { mur: 'centre' }, url, request: await requeteFormulaire([['id', String(id)], ...champs]) });
				await (racine as any)({ depends: () => {}, locals });
				await (echanges as any)({ locals, url: new URL('http://localhost/echanges/centre') });
				await (mur as any)({ locals, params: { mur: 'centre' }, url });
			});
			expect(n2, nom).toBeLessThanOrEqual(BUDGET);
		}
		// « Gérer la publication », sur sa page seulement.
		const gestion: [string, [string, string][]][] = [
			['epingler', [['oui', '1']]],
			['modifier', [['texte', 'Note revue']]]
		];
		for (const [nom, champs] of gestion) {
			const n = await compter(async () => {
				const r = await (actionsPublication as any)[nom]({ locals, params: params(annonce), request: await requeteFormulaire([['id', String(annonce)], ...champs]) });
				expect(r, nom).toMatchObject({ succes: expect.any(String) });
				await page(annonce);
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
		}
	});

	it('mentions : la recherche des personnes (une fois, à la première frappe de @) ; commenter avec @tous et 2 photos, puis le rechargement', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const annonce = await publier(base, base.photos, locals.acteur, 'centre', { type: 'annonce', texte: 'Note' }, maintenantParis());
		// La recherche : les murs de l'acteur et les agents du jour, 151 personnes rendues.
		const n = await compter(async () => {
			const lues = await (await (personnesAMentionner as any)({ locals, params: { mur: 'centre' } })).json();
			expect(lues.personnes).toHaveLength(150);
			expect(lues.tous).toBe(true);
		});
		expect(n).toBeLessThanOrEqual(2);
		const params = { mur: 'centre', id: String(annonce) };
		const n2 = await compter(async () => {
			const request = await requeteFormulaire([['id', String(annonce)], ['texte', 'Lisez @tous et @Agent0 Test'], ['mentions', JSON.stringify([{ id: 'tous', nom: 'tous' }, { id: agent.id, nom: 'Agent0 Test' }])], ['photos', jpeg()], ['photos', jpeg()]]);
			expect(await (actionsPublication.commenter as any)({ locals, params, request })).toMatchObject({ succes: 'Commentaire publié.' });
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url: new URL('http://localhost/echanges/centre') });
			const data = await (publicationSeule as any)({ locals, params });
			expect(data.commentaires[0].photos).toHaveLength(2);
		});
		expect(n2).toBeLessThanOrEqual(BUDGET);
		// Tout le centre a sa ligne de cloche, sans dépasser 100 paramètres par requête.
		expect((await base.select().from(notification)).length).toBe(150);
		expect(base.parametresMax).toBeLessThanOrEqual(100);
	});

	it('/echanges/messages : 30 conversations, dont un groupe de 60 ; la pastille en 2 requêtes au plus', async () => {
		const { base, locals, compter } = await centreDe150();
		const autres = await base.select({ id: personne.id }).from(personne).limit(61);
		const ids = autres.map((p) => p.id).filter((id) => id !== locals.acteur.id);
		for (const id of ids.slice(0, 29)) await envoyer(base, base.photos, { type: 'personne', id }, { personne: locals.acteur.id }, { texte: 'Bonjour' }, maintenantParis());
		await creerGroupe(base, locals.acteur, { nom: 'Tout le monde', membres: ids.slice(0, 59) }, maintenantParis());
		const url = new URL('http://localhost/echanges/messages');
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url });
			const { conversations } = await (messages as any)({ locals, url, depends: () => {} });
			expect(conversations).toHaveLength(30);
		});
		expect(n).toBeLessThanOrEqual(BUDGET);
		expect(await compter(() => (pastille as any)({ locals }))).toBeLessThanOrEqual(2);
	});

	it('/echanges/messages/nouveau, puis un groupe de 60 : chaque étape et la création', async () => {
		const { base, locals, compter } = await centreDe150();
		const autres = await base.select({ id: personne.id }).from(personne).limit(61);
		const ids = autres.map((p) => p.id).filter((id) => id !== locals.acteur.id).slice(0, 59);
		for (const id of ids.slice(0, 30)) await envoyer(base, base.photos, { type: 'personne', id }, { personne: locals.acteur.id }, { texte: 'Bonjour' }, maintenantParis());
		const page = async (chemin: string, charger: () => Promise<unknown>) =>
			compter(async () => {
				await (racine as any)({ depends: () => {}, locals });
				await (echanges as any)({ locals, url: new URL(`http://localhost${chemin}`) });
				await charger();
			});
		const url = (q: string) => new URL(`http://localhost/echanges/messages/nouveau/groupe${q}`);
		const n = [
			await page('/echanges/messages/nouveau', async () => expect((await (nouveauMessage as any)({ locals, url: new URL('http://localhost/echanges/messages/nouveau') })).personnes).toHaveLength(150)),
			await page('/echanges/messages/nouveau/groupe', () => (nouveauGroupe as any)({ locals, url: url('?equipe=1') })),
			await page('/echanges/messages/nouveau/groupe', () => (nouveauGroupe as any)({ locals, url: url(`?etape=nom&nom=Tous${ids.map((id) => `&membres=${id}`).join('')}`) })),
			await compter(async () => {
				const request = await requeteFormulaire([['nom', 'Tous'], ...ids.map((id): [string, string] => ['membres', String(id)])]);
				await expect((actionsGroupe.creer as any)({ locals, request })).rejects.toMatchObject({ status: 303 });
			})
		];
		for (const x of n) expect(x).toBeLessThanOrEqual(BUDGET);
	});
	it('/echanges/messages/[id] : un groupe de 60 et 2 000 messages, par « Répondre en privé » ; l’envoi ; la suite en 3 requêtes au plus', async () => {
		const { base, locals, compter } = await centreDe150();
		const autres = await base.select({ id: personne.id }).from(personne).limit(61);
		const ids = autres.map((p) => p.id).filter((id) => id !== locals.acteur.id).slice(0, 59);
		const id = await creerGroupe(base, locals.acteur, { nom: 'Tout le monde', membres: ids }, '2026-10-01T09:00');
		const lignes = Array.from({ length: 2000 }, (_, i) => ({ conversationId: id, auteur: ids[i % 59]!, texte: `Message ${i}`, creeLe: '2026-10-02T10:00:00', majLe: '2026-10-02T10:00:00' }));
		for (let i = 0; i < lignes.length; i += 10) await base.insert(message).values(lignes.slice(i, i + 10));
		const params = { id: String(id) };
		const url = new URL(`http://localhost/echanges/messages/${id}`);
		let vue: { messages: { id: number }[]; majLe: string } | undefined;
		// Avec 30 autres conversations pour la colonne de gauche.
		for (const autre of ids.slice(0, 30)) await envoyer(base, base.photos, { type: 'personne', id: autre }, { personne: locals.acteur.id }, { texte: 'Bonjour' }, maintenantParis());
		// Arrivée par « Répondre en privé » : la publication est lue par le serveur.
		const pub = await publier(base, base.photos, { type: 'personne', id: ids[0]! }, 'vie', { type: 'message', texte: 'Repas de Noël' }, maintenantParis());
		const n = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url });
			expect((await (layoutMessages as any)({ locals, url, depends: () => {} })).conversations).toHaveLength(31);
			const page = await (conversationOuverte as any)({ locals, params, url: new URL(`${url}?publication=${pub}`) });
			expect(page.prerempli).toBe('À propos de « Repas de Noël » : ');
			vue = page.vue;
		});
		expect(vue!.messages).toHaveLength(40);
		expect(n).toBeLessThanOrEqual(BUDGET);
		const envoi = await compter(async () => {
			await expect((actionsConversation.envoyer as any)({ locals, params, url, request: await requeteFormulaire([['texte', 'Bonjour à tous']]) })).rejects.toMatchObject({ status: 303 });
		});
		expect(envoi).toBeLessThanOrEqual(BUDGET);
		const dernier = vue!.messages.at(-1)!.id;
		const tour = await compter(() => (suite as any)({ locals, params, url: new URL(`http://localhost/echanges/messages/${id}/suite?dernier=${dernier}&maj=${encodeURIComponent(vue!.majLe)}`) }));
		expect(tour).toBeLessThanOrEqual(3);
	});

	it('/echanges/messages/[id]/infos : un groupe de 60 ; chaque geste ; l’ajout de membres', async () => {
		const { base, locals, compter } = await centreDe150();
		const autres = await base.select({ id: personne.id }).from(personne).limit(62);
		const ids = autres.map((p) => p.id).filter((id) => id !== locals.acteur.id);
		const id = await creerGroupe(base, locals.acteur, { nom: 'Tout le monde', membres: ids.slice(0, 58) }, '2026-10-01T09:00');
		const params = { id: String(id) };
		const url = new URL(`http://localhost/echanges/messages/${id}/infos`);
		const page = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url });
			expect((await (infos as any)({ locals, params, url })).infos.membres).toHaveLength(59);
		});
		expect(page).toBeLessThanOrEqual(BUDGET);
		const geste = (nom: keyof typeof actionsInfos, corps: [string, string][]) => compter(async () => void (await (actionsInfos[nom] as any)({ locals, params, url, request: await requeteFormulaire(corps) }).catch(() => {})));
		for (const n of [await geste('nommer', [['personne', String(ids[0])]]), await geste('retirer', [['personne', String(ids[1])]]), await geste('renommer', [['nom', 'Tous']])]) expect(n).toBeLessThanOrEqual(BUDGET);
		// À deux : la fiche courte, et « Voir la fiche » pour le chef de centre.
		const { conversation: aDeux } = await envoyer(base, base.photos, locals.acteur, { personne: ids[0]! }, { texte: 'Bonjour' }, maintenantParis());
		const urlDeux = new URL(`http://localhost/echanges/messages/${aDeux}/infos`);
		const deux = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url: urlDeux });
			expect((await (infos as any)({ locals, params: { id: String(aDeux) }, url: urlDeux })).fiche).toBe(`/agents/${ids[0]}`);
		});
		expect(deux).toBeLessThanOrEqual(BUDGET);
		const ajout = new URL(`http://localhost/echanges/messages/nouveau/groupe?ajouter=${id}`);
		const selection = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals });
			await (echanges as any)({ locals, url: ajout });
			await (nouveauGroupe as any)({ locals, url: ajout });
		});
		expect(selection).toBeLessThanOrEqual(BUDGET);
		const envoi = await compter(async () => {
			const request = await requeteFormulaire([['membres', String(ids[1])], ['membres', String(ids[60])]]);
			await expect((actionsGroupe.ajouter as any)({ locals, url: ajout, request })).rejects.toMatchObject({ status: 303 });
		});
		expect(envoi).toBeLessThanOrEqual(BUDGET);
	});

	it('réservations : la liste, le calendrier, réserver puis Mes réservations, annuler ; 40 réservations déjà prises', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const [vl] = await base.select().from(ressource);
		const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
		const bancs = await ajouterRessource(base, { type: 'super', email: 'a@b.fr' }, { nom: 'Bancs', stock: 999, icone: 'groupe', comiteId: amicale!.id }, maintenantParis());
		const jour = (n: number) => aujourdhuiParis(new Date(Date.now() + n * 864e5));
		for (let i = 0; i < 20; i++) {
			await reserver(base, { type: 'personne', id: agent.id }, vl!.id, { debut: `${jour(2 + i)}T09:00`, fin: `${jour(2 + i)}T12:00` }, maintenantParis());
			await reserver(base, { type: 'personne', id: agent.id }, bancs, { debut: jour(2 + i), fin: jour(3 + i), quantite: 2 }, maintenantParis());
		}
		const pages: [string, () => Promise<unknown>][] = [
			['/reservations', () => (reservations as any)({ locals })],
			['/reservations/[id]', () => (ressourcePage as any)({ locals, params: { id: String(bancs) }, url: new URL('http://localhost/reservations/1') })],
			['/reservations/[id]/reserver', () => (pageReserver as any)({ locals, params: { id: String(vl!.id) }, url: new URL('http://localhost/reservations/1/reserver') })],
			['/reservations/miennes', () => (miennes as any)({ locals, url: new URL('http://localhost/reservations/miennes') })]
		];
		for (const [nom, page] of pages) {
			const n = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals });
				await page();
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
		}
		// Réserver (une demande de bancs qui sonne chez l'amicale), puis la redirection vers Mes réservations.
		const n = await compter(async () => {
			const envoi = (actionsReserver.default as any)({ locals, params: { id: String(bancs) }, request: await requeteFormulaire([['debut', jour(30)], ['fin', jour(31)], ['quantite', '3']]) });
			await expect(envoi).rejects.toMatchObject({ status: 303 });
			await (racine as any)({ depends: () => {}, locals });
			await (miennes as any)({ locals, url: new URL('http://localhost/reservations/miennes') });
		});
		expect(n, 'réserver').toBeLessThanOrEqual(BUDGET);
		const { aVenir } = await (miennes as any)({ locals, url: new URL('http://localhost/reservations/miennes') });
		const m = await compter(async () => {
			expect(await (actionsMiennes.annuler as any)({ locals, request: await requeteFormulaire([['id', String(aVenir[0].id)]]) })).toMatchObject({ succes: expect.any(String) });
			await (racine as any)({ depends: () => {}, locals });
			await (miennes as any)({ locals, url: new URL('http://localhost/reservations/miennes') });
		});
		expect(m, 'annuler').toBeLessThanOrEqual(BUDGET);

		// Le super administrateur gère tout : À valider (20 demandes de bancs), Gérer le matériel, l'accueil ; accepter une demande.
		const gestion = { ...locals, acteur: { type: 'super' as const, email: 'a@b.fr' } };
		const pagesGestion: [string, () => Promise<unknown>][] = [
			['/reservations/a-valider', () => (pageAValider as any)({ locals: gestion })],
			['/reservations/materiel', () => (pageMateriel as any)({ locals: gestion, url: new URL('http://localhost/reservations/materiel') })],
			['/', () => (accueil as any)({ locals: gestion, url: new URL('http://localhost/') })]
		];
		for (const [nom, page] of pagesGestion) {
			const k = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals: gestion });
				await page();
			});
			expect(k, nom).toBeLessThanOrEqual(BUDGET);
		}
		const { demandes } = await (pageAValider as any)({ locals: gestion });
		expect(demandes.length).toBeGreaterThanOrEqual(20);
		const a = await compter(async () => {
			expect(await (actionsAValider.accepter as any)({ locals: gestion, request: await requeteFormulaire([['id', String(demandes[0].demande.id)]]) })).toMatchObject({ succes: expect.any(String) });
			await (racine as any)({ depends: () => {}, locals: gestion });
			await (pageAValider as any)({ locals: gestion });
		});
		expect(a, 'accepter').toBeLessThanOrEqual(BUDGET);
	});

	it('/remplacements : demander (150 disponibles), accepter, chaque page ; réglages des aptitudes', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const ids = (await base.select().from(equipe)).map((e) => e.id);
		const annee = Number(maintenantParis().slice(0, 4));
		for (const a of [annee, annee + 1]) {
			await reglerRoulement(base, locals.acteur, a, ids, maintenantParis());
			await publierAnnee(base, locals.acteur, a, maintenantParis());
		}
		await base.insert(affectationEquipe).values({ personneId: agent.id, equipeId: ids[0]!, debut: '2020-01-01' });
		const deLAgent = { ...locals, acteur: { type: 'personne' as const, id: agent.id } };
		const nuit = (await pourDemander(base, deLAgent.acteur, maintenantParis(), centre.astreinte)).semaines.flatMap((s) => s.tranches).find((t) => t.etat === 'libre')!;
		const demander = await compter(async () => {
			await expect((actionsDemander as any).default({ locals: deLAgent, request: new Request('http://x', { method: 'POST', body: new URLSearchParams([['periode', `${nuit.debut}|${nuit.fin}`], ['pour', 'tous']]) }) })).rejects.toMatchObject({ status: 303 });
		});
		expect(demander, 'demander').toBeLessThanOrEqual(BUDGET);
		// Un créneau de 2 h dans une autre nuit, une heure après son début.
		const autre = (await pourDemander(base, deLAgent.acteur, maintenantParis(), centre.astreinte)).semaines.flatMap((s) => s.tranches).filter((t) => t.etat === 'libre')[1]!;
		const decale = (m: string, h: number) => new Date(Date.parse(`${m}:00Z`) + h * 3_600_000).toISOString().slice(0, 16);
		const creneau = new URLSearchParams([['debut', decale(autre.debut, 1)], ['fin', decale(autre.debut, 3)]]);
		const envoyerCreneau = await compter(async () => {
			await expect((actionsCreneau as any).default({ locals: deLAgent, request: new Request('http://x', { method: 'POST', body: new URLSearchParams([...creneau, ['pour', 'tous']]) }) })).rejects.toMatchObject({ status: 303 });
		});
		expect(envoyerCreneau, 'demander un créneau').toBeLessThanOrEqual(BUDGET);
		// Une troisième nuit, à 30 collègues cochés : pas une requête de plus que « Tout le monde », ni à l'envoi ni à l'étape « À qui ? ».
		const troisieme = (await pourDemander(base, deLAgent.acteur, maintenantParis(), centre.astreinte)).semaines.flatMap((s) => s.tranches).filter((t) => t.etat === 'libre')[2]!;
		const p3 = `${troisieme.debut}|${troisieme.fin}`;
		const { candidats } = await pourDemander(base, deLAgent.acteur, maintenantParis(), centre.astreinte, { periodes: [troisieme] });
		const coches = candidats.slice(0, 30).map((c) => ['pour', String(c.id)] as [string, string]);
		expect(coches).toHaveLength(30);
		const aQui = (suite: string) =>
			compter(async () => {
				await (racine as any)({ depends: () => {}, locals: deLAgent });
				await (pageDemander as any)({ locals: deLAgent, url: new URL(`http://localhost/remplacements/demander?p=${encodeURIComponent(p3)}&etape=qui${suite}`) });
			});
		// Mesurée à chaud : le premier appel remplit ce que l'appli garde en mémoire d'une requête à l'autre.
		await aQui('');
		const sansCoche = await aQui('');
		expect(await aQui(`&${new URLSearchParams(coches)}`), 'à qui ?, 30 cochés').toBe(sansCoche);
		expect(await aQui('&cocher=aptes'), 'à qui ?, le raccourci').toBe(sansCoche);
		const demanderCoches = await compter(async () => {
			await expect((actionsDemander as any).default({ locals: deLAgent, request: new Request('http://x', { method: 'POST', body: new URLSearchParams([['periode', p3], ...coches]) }) })).rejects.toMatchObject({ status: 303 });
		});
		expect(demanderCoches, 'demander à des collègues cochés').toBeLessThanOrEqual(demander);
		// Le chef tient aussi le rôle « Renfort polyvalent » : la liste et la page « Rejoindre une garde ».
		const [joker] = await base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
		await base.insert(responsabiliteDroit).values({ responsabiliteId: joker!.id, droit: 'RENFORT_POLYVALENT' });
		await base.insert(attribution).values({ personneId: locals.acteur.id, responsabiliteId: joker!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		for (const [nom, page, l, url] of [
			['rejoindre une garde', pageRejoindre, locals, '/remplacements/rejoindre'],
			['quelques heures, à qui ?', pageCourt, deLAgent, '/remplacements/court?debut=2026-11-09T20:00&duree=2&etape=qui'],
			['demander, le choix', pageDemander, deLAgent, '/remplacements/demander'],
			['demander, des gardes', pageDemander, deLAgent, '/remplacements/demander?gardes'],
			['demander, à qui ?', pageDemander, deLAgent, `/remplacements/demander?p=${encodeURIComponent(`${nuit.debut}|${nuit.fin}`)}&etape=qui`],
			['manoeuvre', pageEchangeManoeuvre, deLAgent, '/remplacements/manoeuvre'],
			['quelques heures', pageCourt, deLAgent, '/remplacements/court'],
			['un créneau', pageCreneau, deLAgent, '/remplacements/creneau'],
			['un créneau, à qui ?', pageCreneau, deLAgent, `/remplacements/creneau?${creneau}&etape=qui`],
			['un créneau, vérifier', pageCreneau, deLAgent, `/remplacements/creneau?${creneau}&pour=tous&etape=verifier`],
			['liste', remplacements, locals, '/remplacements'],
			['aptitudes', reglagesAptitudes, locals, '/reglages/aptitudes']
		] as const) {
			const n = await compter(async () => {
				await (racine as any)({ depends: () => {}, locals: l });
				await (page as any)({ locals: l, url: new URL(`http://localhost${url}`) });
			});
			expect(n, nom).toBeLessThanOrEqual(BUDGET);
		}
		const { pourMoi } = await (remplacements as any)({ locals, url: new URL('http://localhost/remplacements') });
		const id = String(pourMoi[0].id);
		const accepter = await compter(async () => {
			expect(await (actionsRemplacements as any).accepter({ locals, request: new Request('http://x', { method: 'POST', body: new URLSearchParams([['id', id]]) }) })).toMatchObject({ succes: expect.any(String) });
			await (racine as any)({ depends: () => {}, locals });
			await (remplacements as any)({ locals, url: new URL('http://localhost/remplacements') });
		});
		expect(accepter, 'accepter').toBeLessThanOrEqual(BUDGET);
		// Une partie de l'autre demande (la première heure du créneau) : pas une requête de plus que « Tout ».
		const { pourMoi: encore } = await (remplacements as any)({ locals, url: new URL('http://localhost/remplacements') });
		const autreDemande = encore[0];
		const debutPartie = autreDemande.periodes[0].debut as string;
		const finPartie = decale(debutPartie, 1);
		const partie = await compter(async () => {
			expect(await (actionsDemandeRemplacement as any).prendrePartie({ locals, request: new Request('http://x', { method: 'POST', body: new URLSearchParams([['id', String(autreDemande.id)], ['debut', debutPartie], ['fin', finPartie]]) }) })).toMatchObject({ succes: expect.any(String) });
			await (racine as any)({ depends: () => {}, locals });
			await (remplacements as any)({ locals, url: new URL('http://localhost/remplacements') });
		});
		expect(partie, 'prendre une partie').toBeLessThanOrEqual(accepter);
		const detail = await compter(async () => {
			await (racine as any)({ depends: () => {}, locals: deLAgent });
			await (demandeRemplacementPage as any)({ locals: deLAgent, params: { id }, url: new URL(`http://localhost/remplacements/${id}?envoyee`) });
		});
		expect(detail, 'détail').toBeLessThanOrEqual(BUDGET);
	});
});

describe('le suivi du centre', () => {
	it('une page du journal à la fois, en une requête, même avec un long journal ; la cloche du chef reste dans la requête de l’en-tête', async () => {
		const { base, locals, agent, compter } = await centreDe150();
		const enTete = await compter(() => (racine as any)({ depends: () => {}, locals }));
		const lignes = Array.from({ length: 2000 }, (_, i) => ({ quand: `2026-11-18T10:${String(i % 60).padStart(2, '0')}`, acteur: `personne:${agent.id}`, action: i % 3 ? 'changer_statut' : 'creer_conversation', cibleType: 'personne', cibleId: agent.id }));
		for (let i = 0; i < lignes.length; i += 50) await base.insert(journal).values(lignes.slice(i, i + 50));
		expect(await compter(async () => { expect((await (racine as any)({ depends: () => {}, locals })).cloche).toBe(1); })).toBe(enTete);
		expect(await compter(async () => { expect((await (pageSuivi as any)({ locals, url: new URL('http://x/suivi') })).lignes).toHaveLength(25); })).toBe(1);
		// Filtrée par sujet, ou la suite : toujours une requête et 25 lignes.
		expect(await compter(async () => { expect((await (pageSuivi as any)({ locals, url: new URL('http://x/suivi?sujet=agents&avant=1500') })).lignes).toHaveLength(25); })).toBe(1);
	});
});
