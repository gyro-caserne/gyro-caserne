import { ancienneteDuMatin, creerBaseD1, creerBasePhotos, effacerAgentsPartis, equipeSansChefDemain, effacerAnciens, gardesDuMatin, effacerSouhaitsPasses, effacerVieillesDemandesReferents, effacerPdfOrphelins, effacerPhotosOrphelines, effacerVieillesNotifications, effacerVieillesPublications, effacerVieillesReservations, fileDEnvoisVide, mettreAJourReleves, planningDuMatin, rappelsEte, remplacementsDuMoment, resumeErreur, type SondagePetitDejeuner } from '@gyro-caserne/socle';
import { aujourdhuiParis, maintenantParis } from './lib/aujourdhui.ts';
import { envoyerCourriel, type EnvCourriel } from './lib/server/courriel.ts';
import { envoyerLot } from './lib/server/envoi-push.ts';
import { clesVapid, type EnvVapid } from './lib/server/webpush.ts';

// Le gestionnaire planifié du worker (voir entree-du-worker.ts). Chargé par Wrangler hors de SvelteKit : imports relatifs, sans les alias de SvelteKit.

// La date, à Paris, `mois` mois avant `quand` (même jour, ou dernier jour du mois s'il n'existe pas).
export function limiteDeConservation(quand: Date, mois: number): string {
	const [annee, m, jour] = aujourdhuiParis(quand).split('-').map(Number) as [number, number, number];
	const vise = new Date(Date.UTC(annee, m - 1 - mois, 1));
	const dernierJour = new Date(Date.UTC(vise.getUTCFullYear(), vise.getUTCMonth() + 1, 0)).getUTCDate();
	vise.setUTCDate(Math.min(jour, dernierJour));
	return vise.toISOString().slice(0, 10);
}

type Env = EnvVapid & EnvCourriel & { BASE: D1Database; PHOTOS: D1Database; VIGILANCE_CLE?: string; SUPER_ADMINS?: string; JOURNAL_DES_PAGES?: boolean };

// Les notifications du fil sont gardées 30 jours.
const CONSERVATION_NOTIFICATIONS_JOURS = 30;
const CONSERVATION_DEMANDES_MOIS = 24;
// Les données d'un agent parti sont effacées 12 mois après son dernier départ (décision 0029).
const CONSERVATION_PARTIS_MOIS = 12;
// Le ménage, chaque nuit ; le réveil, toutes les dix minutes (chaque réveil démarre à froid : décision 0012). Voir wrangler.jsonc.
export const CRON_NUIT = '30 3 * * *';
export const CRON_REVEIL = '*/10 * * * *';

// Le worker de SvelteKit, plus le gestionnaire planifié.
export function avecPlanifie<K extends { fetch: unknown }>(kit: K, centre: { conservationMessagesMois: number; conservationPublicationsMois: number; position: { latitude: number; longitude: number }; departement?: string; manoeuvres: SondagePetitDejeuner; astreinte: Parameters<typeof equipeSansChefDemain>[2] }) {
	return {
		fetch: kit.fetch,
		scheduled(controleur: ScheduledController, env: Env, ctx: ExecutionContext) {
			// Une ligne fixe au journal, avant le travail : une coupure y est nommée (décision 0037). Seulement là où le journal des requêtes est gardé.
			if (env.JOURNAL_DES_PAGES === true) {
				if (controleur.cron === CRON_NUIT) console.log('Page ménage de la nuit');
				else console.log('Page réveil');
			}
			// Une tâche du réveil qui met des envois en file (annonce, relance, vigilance rouge) : le lot part ensuite.
			let misEnFile = false;
			const base = creerBaseD1(env.BASE, () => {
				misEnFile = true;
			});
			if (controleur.cron !== CRON_NUIT) {
				const taches: Promise<unknown>[] = [];
				// L'heure prévue du réveil (même s'il part en retard) : 8 h 00, 8 h 10…
				const maintenant = maintenantParis(new Date(controleur.scheduledTime));
				// Les manœuvres du planning s'annoncent le matin, pas en pleine nuit : à 8 h (Paris), et à 8 h 10 si le passage de 8 h a manqué.
				// Une annonce faite n'est jamais refaite ; deux passages espacés ne se croisent pas.
				if (['08:00', '08:10'].includes(maintenant.slice(11, 16))) {
					taches.push(planningDuMatin(base, maintenant, centre.manoeuvres).catch((e) => console.error('Planning du matin', resumeErreur(e))));
					// Les rappels des vacances d'été : chacun n'est envoyé qu'une fois.
					taches.push(rappelsEte(base, maintenant).catch((e) => console.error('Rappels de l’été', resumeErreur(e))));
					// La veille d'une relève : l'équipe d'astreinte sans chef de garde, en urgence au chef de centre et à l'adjoint (rien n'est lu les autres jours).
					taches.push(equipeSansChefDemain(base, maintenant, centre.astreinte).catch((e) => console.error('Équipe sans chef', resumeErreur(e))));
					// Les paliers d'ancienneté dans 30 jours : la cloche du chef et de l'adjoint, et un e-mail qui les liste (rien sans palier, jamais deux fois).
					taches.push(
						ancienneteDuMatin(base, maintenant)
							.then(async (courriels) => {
								const origine = env.BETTER_AUTH_URL ? new URL(env.BETTER_AUTH_URL).origin : '';
								for (const c of courriels) await envoyerCourriel(env, { a: c.a, sujet: c.titre, texte: `${c.titre}\n${c.texte}\n\n${origine}${c.url}\n` }).catch((e) => console.error('Courriel d’ancienneté non envoyé', resumeErreur(e)));
							})
							.catch((e) => console.error('Ancienneté', resumeErreur(e)))
					);
				}
				// L'armement des gardes des 7 prochains jours (décision 0052) : son propre réveil, à 7 h 50, et à 8 h 20 si celui de 7 h 50 a manqué.
				// À part des tâches de 8 h : une coupure de son calcul ne les fait pas tomber.
				if (['07:50', '08:20'].includes(maintenant.slice(11, 16))) taches.push(gardesDuMatin(base, maintenant, centre.astreinte).catch((e) => console.error('Armement des gardes', resumeErreur(e))));
				// Les remplacements : expirés au début de leur période, relancés la veille. Toutes les dix minutes, à chaque réveil.
				if (maintenant[15] === '0') taches.push(remplacementsDuMoment(base, maintenant).catch((e) => console.error('Remplacements du moment', resumeErreur(e))));
				// La météo et la vigilance : regardées à chaque réveil, la météo redemandée si elle a plus d'une heure, la vigilance à chaque réveil (décision 0012).
				const lieu = { position: centre.position, departement: centre.departement };
				taches.push(mettreAJourReleves(base, lieu, maintenant.slice(0, 16), fetch, env.VIGILANCE_CLE).catch((e) => console.error('Météo', resumeErreur(e))));
				// Puis un lot d'envois au téléphone : ce que ce réveil a mis en file, et ce qui reste en file au-delà du lot envoyé dès le geste.
				// La file, lue après les tâches : vide, et rien mis en file par elles, le lot n'est pas pris. Illisible : il l'est.
				const fileVide = () => fileDEnvoisVide(base).catch(() => false);
				ctx.waitUntil(
					Promise.allSettled(taches)
						.then(async () => (!misEnFile && (await fileVide()) ? null : envoyerLot(base, clesVapid(env))))
						.catch((e) => console.error('Envois du réveil', resumeErreur(e)))
				);
				return;
			}
			const quand = new Date(controleur.scheduledTime);
			const avant = limiteDeConservation(quand, centre.conservationMessagesMois);
			const notifications = aujourdhuiParis(new Date(quand.getTime() - CONSERVATION_NOTIFICATIONS_JOURS * 86_400_000));
			// Les réservations sont gardées un an après leur fin.
			const reservations = limiteDeConservation(quand, 12);
			// Les publications des murs et leurs photos, sauf épinglées.
			const publications = limiteDeConservation(quand, centre.conservationPublicationsMois);
			// Les demandes aux référents finies, avec leur fil : 24 mois, comme les publications (décisions 0023 et 0043).
			const demandes = limiteDeConservation(quand, CONSERVATION_DEMANDES_MOIS);
			const photos = creerBasePhotos(env.PHOTOS);
			ctx.waitUntil(
				Promise.all([
					effacerAnciens(base, photos, avant),
					effacerVieillesPublications(base, photos, publications),
					effacerVieillesNotifications(base, notifications),
					// Les souhaits d'anniversaire et les félicitations d'ancienneté ne passent pas la journée (décisions 0033 et 0047).
					effacerSouhaitsPasses(base, aujourdhuiParis(quand)),
					effacerVieillesReservations(base, reservations),
					effacerVieillesDemandesReferents(base, demandes),
					// Les adresses des super administrateurs (séparées par des virgules) : leur compte n'est jamais touché.
					effacerAgentsPartis(base, limiteDeConservation(quand, CONSERVATION_PARTIS_MOIS), aujourdhuiParis(quand), (env.SUPER_ADMINS ?? '').split(',').map((a) => a.trim()).filter(Boolean)),
					// Les octets de PHOTOS que plus rien ne référence (un effacement raté) : une tranche par nuit.
					effacerPhotosOrphelines(base, photos, maintenantParis(quand)),
					effacerPdfOrphelins(base, photos, maintenantParis(quand))
				]).catch((e) => console.error('Ménage de la nuit', resumeErreur(e)))
			);
		}
	};
}
