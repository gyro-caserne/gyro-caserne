import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Un téléphone dont l'activation des notifications a échoué ou tarde : une ligne au journal, l'étape, la famille du navigateur
// et si l'appli est installée, rien sur la personne.
const ETAPES = new Set(['autorisation-lente', 'autorisation', 'service-worker', 'service', 'serveur']);
const NAVIGATEURS = new Set(['samsung', 'edge', 'chrome', 'firefox', 'safari', 'autre']);

export const POST: RequestHandler = async ({ locals, request }) => {
	if (locals.acteur?.type !== 'personne') error(401, 'Connexion requise');
	const corps = (await request.json().catch(() => null)) as { etape?: unknown; navigateur?: unknown; installee?: unknown } | null;
	const connu = (valeur: unknown, liste: Set<string>) => (typeof valeur === 'string' && liste.has(valeur) ? valeur : 'inconnue');
	const ou = corps?.installee === true ? 'appli installée' : 'navigateur';
	console.warn(`Activation des notifications, étape ${connu(corps?.etape, ETAPES)}, ${connu(corps?.navigateur, NAVIGATEURS)}, ${ou}`);
	return new Response(null, { status: 204 });
};
