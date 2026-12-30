import { describe, expect, it, vi } from 'vitest';
import { ancienneteDuMatin, gardesDuMatin, effacerAgentsPartis, effacerAnciens, equipeSansChefDemain, fileDEnvoisVide, effacerPdfOrphelins, effacerPhotosOrphelines, effacerSouhaitsPasses, effacerVieillesDemandesReferents, effacerVieillesNotifications, effacerVieillesPublications, effacerVieillesReservations, mettreAJourReleves, planningDuMatin, rappelsEte, remplacementsDuMoment } from '@gyro-caserne/socle';
import { envoyerCourriel } from './lib/server/courriel.ts';
import { envoyerLot } from './lib/server/envoi-push.ts';
import { avecPlanifie, limiteDeConservation } from './planifie.ts';

vi.mock('@gyro-caserne/socle', async (original) => ({ ...(await original<typeof import('@gyro-caserne/socle')>()), effacerAgentsPartis: vi.fn(async () => 0), effacerAnciens: vi.fn(async () => {}), fileDEnvoisVide: vi.fn(async () => false), effacerPhotosOrphelines: vi.fn(async () => 0), effacerPdfOrphelins: vi.fn(async () => 0), effacerSouhaitsPasses: vi.fn(async () => {}), effacerVieillesPublications: vi.fn(async () => 0), effacerVieillesNotifications: vi.fn(async () => {}), effacerVieillesReservations: vi.fn(async () => {}), effacerVieillesDemandesReferents: vi.fn(async () => {}), mettreAJourReleves: vi.fn(async () => {}), planningDuMatin: vi.fn(async () => ({ publiees: 0, relances: 0 })), rappelsEte: vi.fn(async () => 0), remplacementsDuMoment: vi.fn(async () => ({ expirees: 0, relances: 0 })), equipeSansChefDemain: vi.fn(async () => 0), ancienneteDuMatin: vi.fn(async () => []), gardesDuMatin: vi.fn(async () => 0) }));
vi.mock('./lib/server/courriel.ts', () => ({ envoyerCourriel: vi.fn(async () => {}) }));
vi.mock('./lib/server/envoi-push.ts', () => ({ envoyerLot: vi.fn(async () => ({ envoyes: 0, perimes: 0 })) }));

describe('limiteDeConservation', () => {
	it('le même jour, tant de mois plus tôt, à Paris', () => {
		expect(limiteDeConservation(new Date('2026-10-29T03:30:00Z'), 12)).toBe('2025-10-29');
		// 23 h 30 à Greenwich, mais déjà le lendemain à Paris.
		expect(limiteDeConservation(new Date('2026-10-28T23:30:00Z'), 12)).toBe('2025-10-29');
		expect(limiteDeConservation(new Date('2026-01-15T03:30:00Z'), 3)).toBe('2025-10-15');
	});

	it('un jour qui n’existe pas le mois visé devient le dernier du mois', () => {
		expect(limiteDeConservation(new Date('2026-03-31T03:30:00Z'), 1)).toBe('2026-02-28');
		expect(limiteDeConservation(new Date('2028-02-29T03:30:00Z'), 12)).toBe('2027-02-28');
	});
});

const ASTREINTE = { debut: { jour: 'vendredi', heure: '18:00' }, fin: { jour: 'vendredi', heure: '06:00' }, reference: { date: '2026-01-02', equipe: 1 } } as const;

describe('avecPlanifie', () => {
	const lancer = async (cron: string, quand: string, env: Record<string, unknown> = {}) => {
		vi.clearAllMocks();
		const kit = { fetch: vi.fn() };
		const worker = avecPlanifie(kit, { conservationMessagesMois: 6, conservationPublicationsMois: 24, position: { latitude: 48.1, longitude: -1.7 }, departement: '35', manoeuvres: { petitDejeuner: ['Croissant', 'Rien pour moi'], petitDejeunerPlusieurs: false, petitDejeunerSeul: null }, astreinte: ASTREINTE });
		expect(worker.fetch).toBe(kit.fetch);
		const attendus: Promise<unknown>[] = [];
		worker.scheduled({ cron, scheduledTime: Date.parse(quand) } as never, { BASE: {}, PHOTOS: {}, ...env } as never, { waitUntil: (p: Promise<unknown>) => attendus.push(p) } as never);
		await Promise.all(attendus);
		return attendus;
	};

	// Une ligne fixe au journal de Cloudflare (décision 0037) : une coupure du réveil ou du ménage y est nommée.
	it('écrit au journal « Page réveil » ou « Page ménage de la nuit », avant le travail, là où celui des requêtes est gardé', async () => {
		const journal = vi.spyOn(console, 'log').mockImplementation(() => {});
		await lancer('*/10 * * * *', '2026-11-15T07:00:00Z', { JOURNAL_DES_PAGES: true });
		expect(journal.mock.calls).toEqual([['Page réveil']]);
		await lancer('30 3 * * *', '2026-10-29T03:30:00Z', { JOURNAL_DES_PAGES: true });
		expect(journal.mock.calls).toEqual([['Page ménage de la nuit']]);
		journal.mockRestore();
	});

	it('rien au journal là où celui des requêtes est coupé (production)', async () => {
		const journal = vi.spyOn(console, 'log').mockImplementation(() => {});
		await lancer('*/10 * * * *', '2026-11-15T07:00:00Z', { JOURNAL_DES_PAGES: false });
		expect(journal).not.toHaveBeenCalled();
		await lancer('30 3 * * *', '2026-10-29T03:30:00Z');
		expect(journal).not.toHaveBeenCalled();
		journal.mockRestore();
	});

	it('chaque nuit : messages et publications plus anciens que la durée du centre, notifications de plus de 30 jours ; rien n’est envoyé', async () => {
		expect(await lancer('30 3 * * *', '2026-10-29T03:30:00Z')).toHaveLength(1);
		expect(vi.mocked(effacerAnciens).mock.calls[0]![2]).toBe('2026-04-29');
		expect(vi.mocked(effacerVieillesNotifications).mock.calls[0]![1]).toBe('2026-09-29');
		// Les réservations finies depuis plus d'un an.
		expect(vi.mocked(effacerVieillesReservations).mock.calls[0]![1]).toBe('2025-10-29');
		// Les publications des murs plus anciennes que la durée du centre (24 mois ici).
		expect(vi.mocked(effacerVieillesPublications).mock.calls[0]![2]).toBe('2024-10-29');
		// Les demandes aux référents finies depuis plus de 24 mois.
		expect(vi.mocked(effacerVieillesDemandesReferents).mock.calls[0]![1]).toBe('2024-10-29');
		// Les agents partis depuis 12 mois (ce jour-là compris) : leurs données sont effacées, datées du jour à Paris.
		expect(vi.mocked(effacerAgentsPartis).mock.calls[0]!.slice(1)).toEqual(['2025-10-29', '2026-10-29', []]);
		// Le ménage des photos orphelines, à l'heure de Paris.
		expect(vi.mocked(effacerPhotosOrphelines).mock.calls[0]![2]).toBe('2026-10-29T04:30:00');
		expect(vi.mocked(effacerPdfOrphelins).mock.calls[0]![2]).toBe('2026-10-29T04:30:00');
		// Les souhaits d'anniversaire de la veille, au jour de Paris.
		expect(vi.mocked(effacerSouhaitsPasses).mock.calls[0]![1]).toBe('2026-10-29');
		expect(envoyerLot).not.toHaveBeenCalled();
	});

	it('l’effacement des partis ne touche jamais au compte d’un super administrateur : il reçoit leurs adresses', async () => {
		await lancer('30 3 * * *', '2026-10-29T03:30:00Z', { SUPER_ADMINS: ' a@b.fr, c@d.fr ,' });
		expect(vi.mocked(effacerAgentsPartis).mock.calls[0]![3]).toEqual(['a@b.fr', 'c@d.fr']);
	});

	it('à chaque réveil (toutes les dix minutes) : un lot d’envois au téléphone, filet des envois ratés, avec les clés VAPID du centre (nulles sans secrets)', async () => {
		await lancer('*/10 * * * *', '2026-10-29T10:10:00Z');
		expect(envoyerLot).toHaveBeenCalledOnce();
		expect(vi.mocked(envoyerLot).mock.calls[0]![1]).toBeNull();
		expect(effacerAnciens).not.toHaveBeenCalled();
		expect(effacerVieillesPublications).not.toHaveBeenCalled();
		expect(effacerPhotosOrphelines).not.toHaveBeenCalled();
		expect(effacerPdfOrphelins).not.toHaveBeenCalled();
		expect(effacerAgentsPartis).not.toHaveBeenCalled();
	});

	// Le plus souvent, la file est vide : le lot n'est alors pas même lu (sa lecture compte la cloche de chacun, coûteuse).
	it('file vide après les tâches du réveil, et rien mis en file par elles : pas de lot', async () => {
		const ordre: string[] = [];
		vi.mocked(fileDEnvoisVide).mockImplementationOnce(async () => (ordre.push('file'), true));
		vi.mocked(remplacementsDuMoment).mockImplementationOnce((async () => {
			await new Promise((r) => setTimeout(r, 5));
			ordre.push('remplacements');
			return { expirees: 0, relances: 0 };
		}) as never);
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z');
		// Lue après les tâches : ce qu'un geste met en file pendant le réveil part encore avec son lot.
		expect(ordre).toEqual(['remplacements', 'file']);
		expect(envoyerLot).not.toHaveBeenCalled();
	});

	it('file vide au réveil, mais une tâche du réveil met en file : le lot part', async () => {
		vi.mocked(fileDEnvoisVide).mockResolvedValueOnce(true);
		vi.mocked(remplacementsDuMoment).mockImplementationOnce((async (base: { $client: D1Database }) => {
			base.$client.prepare('insert into "envoi_push" ("abonnement_id") values (1)');
			return { expirees: 1, relances: 0 };
		}) as never);
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z', { BASE: { prepare: () => ({}) } });
		expect(envoyerLot).toHaveBeenCalledOnce();
		// La file n'a pas même été lue : sa réponse prévue reste à retirer.
		expect(fileDEnvoisVide).not.toHaveBeenCalled();
		vi.mocked(fileDEnvoisVide).mockReset();
	});

	it('la file illisible : le lot part quand même', async () => {
		vi.mocked(fileDEnvoisVide).mockRejectedValueOnce(new Error('D1 indisponible'));
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z');
		expect(envoyerLot).toHaveBeenCalledOnce();
	});

	it('le lot part après le reste du réveil : les annonces de 8 h et les relances partent au téléphone tout de suite', async () => {
		const ordre: string[] = [];
		const plusTard = (quoi: string) => async () => {
			await new Promise((r) => setTimeout(r, 5));
			ordre.push(quoi);
			return { publiees: 0, relances: 0, expirees: 0 };
		};
		vi.mocked(planningDuMatin).mockImplementationOnce(plusTard('planning') as never);
		vi.mocked(remplacementsDuMoment).mockImplementationOnce(plusTard('remplacements') as never);
		vi.mocked(envoyerLot).mockImplementationOnce(async () => (ordre.push('envoi'), { envoyes: 0, perimes: 0 }));
		const attendus: Promise<unknown>[] = [];
		const worker = avecPlanifie({ fetch: vi.fn() }, { conservationMessagesMois: 6, conservationPublicationsMois: 24, position: { latitude: 48.1, longitude: -1.7 }, manoeuvres: { petitDejeuner: ['Oui', 'Non'], petitDejeunerPlusieurs: false, petitDejeunerSeul: null }, astreinte: ASTREINTE });
		worker.scheduled({ cron: '*/10 * * * *', scheduledTime: Date.parse('2026-11-15T07:00:00Z') } as never, { BASE: {}, PHOTOS: {} } as never, { waitUntil: (p: Promise<unknown>) => attendus.push(p) } as never);
		await Promise.all(attendus);
		expect(ordre).toHaveLength(3);
		expect(ordre.at(-1)).toBe('envoi');
	});

	it('le matin, à 8 h et 8 h 10 à Paris : les manœuvres du planning (annonces et relances), pas la nuit', async () => {
		await lancer('*/10 * * * *', '2026-11-15T07:00:00Z');
		expect(planningDuMatin).toHaveBeenCalledOnce();
		expect(vi.mocked(planningDuMatin).mock.calls[0]![1]).toBe('2026-11-15T08:00:00');
		// Avec les choix du petit-déjeuner du centre.
		expect(vi.mocked(planningDuMatin).mock.calls[0]![2]).toEqual({ petitDejeuner: ['Croissant', 'Rien pour moi'], petitDejeunerPlusieurs: false, petitDejeunerSeul: null });
		// Les rappels des vacances d'été partent avec.
		expect(vi.mocked(rappelsEte).mock.calls[0]![1]).toBe('2026-11-15T08:00:00');
		await lancer('*/10 * * * *', '2026-11-15T07:10:00Z');
		expect(planningDuMatin).toHaveBeenCalledOnce();
		expect(envoyerLot).toHaveBeenCalledOnce();
		// Les réveils voisins (8 h 20, 7 h 50) et 8 h l'été (6 h à Greenwich) n'annoncent rien.
		for (const quand of ['2026-11-15T07:20:00Z', '2026-11-15T06:50:00Z', '2026-07-15T07:00:00Z']) {
			await lancer('*/10 * * * *', quand);
			expect(planningDuMatin, quand).not.toHaveBeenCalled();
		}
		await lancer('30 3 * * *', '2026-11-15T03:30:00Z');
		expect(planningDuMatin).not.toHaveBeenCalled();
	});

	it('l’armement des gardes a son propre réveil, 7 h 50 et 8 h 20 : les tâches de 8 h n’en dépendent pas', async () => {
		await lancer('*/10 * * * *', '2026-11-15T07:00:00Z');
		expect(gardesDuMatin).not.toHaveBeenCalled();
		expect(planningDuMatin).toHaveBeenCalledOnce();
		// Une coupure de l'armement à 7 h 50 ne touche que lui.
		vi.mocked(gardesDuMatin).mockRejectedValueOnce(new Error('coupure'));
		const erreur = vi.spyOn(console, 'error').mockImplementation(() => {});
		await lancer('*/10 * * * *', '2026-11-15T06:50:00Z');
		expect(vi.mocked(gardesDuMatin).mock.calls[0]!.slice(1)).toEqual(['2026-11-15T07:50:00', ASTREINTE]);
		expect(planningDuMatin).not.toHaveBeenCalled();
		expect(erreur.mock.calls[0]![0]).toBe('Armement des gardes');
		erreur.mockRestore();
		await lancer('*/10 * * * *', '2026-11-15T07:20:00Z');
		expect(vi.mocked(gardesDuMatin).mock.calls[0]![1]).toBe('2026-11-15T08:20:00');
		await lancer('*/10 * * * *', '2026-11-15T07:10:00Z');
		expect(gardesDuMatin).not.toHaveBeenCalled();
	});

	it('à 8 h et 8 h 10 : l’urgence « équipe sans chef de garde demain », avec le réglage d’astreinte du centre ; pas aux autres réveils', async () => {
		await lancer('*/10 * * * *', '2026-11-15T07:00:00Z');
		expect(vi.mocked(equipeSansChefDemain).mock.calls[0]!.slice(1)).toEqual(['2026-11-15T08:00:00', ASTREINTE]);
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z');
		expect(equipeSansChefDemain).not.toHaveBeenCalled();
	});

	it('à 8 h et 8 h 10 : les paliers d’ancienneté dans 30 jours, et leurs e-mails avec le lien de l’appli ; pas aux autres réveils', async () => {
		vi.mocked(ancienneteDuMatin).mockImplementation(async () => [{ a: 'claire@exemple.fr', titre: 'Palier d’ancienneté dans 30 jours', texte: 'Dans 30 jours, le 15 décembre, Thomas Agent atteint 10 ans de service.', url: '/agents/3' }]);
		await lancer('*/10 * * * *', '2026-11-15T07:00:00Z', { BETTER_AUTH_URL: 'https://caserne.exemple.fr' });
		expect(vi.mocked(ancienneteDuMatin).mock.calls[0]![1]).toBe('2026-11-15T08:00:00');
		expect(vi.mocked(envoyerCourriel).mock.calls.map((c) => c[1])).toEqual([{ a: 'claire@exemple.fr', sujet: 'Palier d’ancienneté dans 30 jours', texte: 'Palier d’ancienneté dans 30 jours\nDans 30 jours, le 15 décembre, Thomas Agent atteint 10 ans de service.\n\nhttps://caserne.exemple.fr/agents/3\n' }]);
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z');
		expect(ancienneteDuMatin).not.toHaveBeenCalled();
		vi.mocked(ancienneteDuMatin).mockImplementation(async () => []);
	});

	it('à chaque réveil, toutes les dix minutes : les remplacements (expirés, relancés la veille) ; un réveil à 5 ne les fait pas', async () => {
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z');
		expect(remplacementsDuMoment).toHaveBeenCalledOnce();
		expect(vi.mocked(remplacementsDuMoment).mock.calls[0]![1]).toBe('2026-11-15T10:20:00');
		await lancer('*/10 * * * *', '2026-11-15T09:25:00Z');
		expect(remplacementsDuMoment).not.toHaveBeenCalled();
	});

	it('à chaque réveil : la météo et la vigilance du centre (clé facultative)', async () => {
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z', { VIGILANCE_CLE: 'cle-fictive' });
		expect(mettreAJourReleves).toHaveBeenCalledOnce();
		const [, lieu, maintenant, recuperer, cle] = vi.mocked(mettreAJourReleves).mock.calls[0]!;
		expect(lieu).toEqual({ position: { latitude: 48.1, longitude: -1.7 }, departement: '35' });
		expect(maintenant).toBe('2026-11-15T10:20');
		expect(typeof recuperer).toBe('function');
		expect(cle).toBe('cle-fictive');
		await lancer('*/10 * * * *', '2026-11-15T09:20:00Z');
		expect(vi.mocked(mettreAJourReleves).mock.calls[0]![4]).toBeUndefined();
		await lancer('*/10 * * * *', '2026-11-15T09:30:00Z');
		expect(mettreAJourReleves).toHaveBeenCalledOnce();
		await lancer('30 3 * * *', '2026-11-15T03:35:00Z');
		expect(mettreAJourReleves).not.toHaveBeenCalled();
	});

	// Décision 0036 : une tâche planifiée qui échoue est écrite résumée, sans les valeurs de la requête (adresses des super administrateurs).
	it('une erreur de la nuit ou du réveil est écrite résumée, sans rejet', async () => {
		const erreur = vi.spyOn(console, 'error').mockImplementation(() => {});
		const panne = () => Promise.reject(new Error('Failed query: delete\nparams: a@b.fr'));
		// lancer() remet les espions à zéro : chaque passage est vérifié tout de suite.
		vi.mocked(effacerAgentsPartis).mockImplementationOnce(panne);
		await lancer('30 3 * * *', '2026-10-29T03:30:00Z', { SUPER_ADMINS: 'a@b.fr' });
		expect(erreur).toHaveBeenCalledWith('Ménage de la nuit', expect.stringContaining('Failed query'));
		expect(erreur.mock.calls.flat().join(' ')).not.toContain('a@b.fr');
		vi.mocked(envoyerLot).mockImplementationOnce(panne);
		await lancer('*/10 * * * *', '2026-10-29T10:10:00Z');
		expect(erreur).toHaveBeenCalledWith('Envois du réveil', expect.stringContaining('Failed query'));
		expect(erreur.mock.calls.flat().join(' ')).not.toContain('a@b.fr');
		erreur.mockRestore();
	});
});
