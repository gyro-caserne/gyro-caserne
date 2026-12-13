import { error } from '@sveltejs/kit';
import { apercuPdf, DonneeInvalide, RefusDroit } from '@gyro-caserne/socle';
import { aujourdhuiParis } from '#lib/aujourdhui.ts';
import type { RequestHandler } from './$types';

// La page 1 du PDF d'une publication, en photo, seulement pour qui peut lire son mur.
export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.acteur) error(401, 'Connexion requise');
	if (!/^\d+$/.test(params.id)) error(404, 'Aperçu inconnu');
	try {
		const { type, donnees } = await apercuPdf(locals.base, locals.basePhotos, locals.acteur, Number(params.id), aujourdhuiParis());
		return new Response(donnees as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
	} catch (erreur) {
		if (erreur instanceof RefusDroit) error(403, 'Aperçu non accessible');
		if (erreur instanceof DonneeInvalide) error(404, 'Aperçu inconnu');
		throw erreur;
	}
};
