import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Un téléphone dont l'activation des notifications a échoué : une ligne au journal, l'étape seulement, rien sur la personne.
const ETAPES = new Set(['autorisation', 'service-worker', 'service', 'serveur']);

export const POST: RequestHandler = async ({ locals, request }) => {
	if (locals.acteur?.type !== 'personne') error(401, 'Connexion requise');
	const etape = ((await request.json().catch(() => null)) as { etape?: unknown } | null)?.etape;
	const etapeConnue = typeof etape === 'string' && ETAPES.has(etape) ? etape : 'inconnue';
	console.warn(`Activation des notifications échouée, étape ${etapeConnue}`);
	return new Response(null, { status: 204 });
};
