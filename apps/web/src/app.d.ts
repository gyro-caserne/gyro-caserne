import type { Acteur, Base, BasePhotos } from '@gyro-caserne/socle';
import type { Affichage } from '#lib/affichage.ts';
import type { Auth, EnvAuth } from '#lib/server/auth.ts';
import type { EnvVapid } from '#lib/server/webpush.ts';

declare global {
	namespace App {
		interface Locals {
			base: Base;
			// Les octets des photos, à part de la base principale (décision 0010).
			basePhotos: BasePhotos;
			auth: Auth;
			// Null : personne n'est connecté, ou l'adresse n'a plus accès.
			acteur: Acteur | null;
			// Adresses des super administrateurs : aucune fiche ne peut les prendre.
			superAdmins: string[];
			affichage: Affichage;
			// waitUntil de Cloudflare : finir un travail après la réponse (les notifications).
			enArrierePlan?: (tache: Promise<unknown>) => void;
			// Clé publique VAPID du centre, pour abonner un appareil ; nulle sans secrets.
			clePublique?: string | null;
			// Envoyer un e-mail (Brevo) ; absent hors du Worker (tests).
			courriel?: (m: { a: string; sujet: string; texte: string }) => Promise<void>;
		}
		// Des photos ouvertes en grand (Visionneuse), et celle touchée : un seul pas d'historique, que le retour du téléphone referme.
		interface PageState {
			photo?: { photos: { src: string; alt: string }[]; index: number };
			// Un PDF ouvert dans la même visionneuse : son adresse et son nom.
			pdf?: { src: string; nom: string };
		}
	}
	// Variables Cloudflare de l'appli, lues avec `import { env } from 'cloudflare:workers'`
	namespace Cloudflare {
		interface Env extends EnvAuth, EnvVapid {
			BASE: D1Database;
			PHOTOS: D1Database;
			// Clé de l'API Vigilance de Météo-France (secret) ; sans elle, pas de bandeau de vigilance.
			VIGILANCE_CLE?: string;
			// La ligne « Page … » au journal de Cloudflare, là où celui des requêtes est gardé (décision 0037) ; dans wrangler.jsonc.
			JOURNAL_DES_PAGES?: boolean;
		}
	}
}

export {};
