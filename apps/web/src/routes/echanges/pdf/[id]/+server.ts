import { error } from '@sveltejs/kit';
import { DonneeInvalide, pdfDePublication, RefusDroit } from '@gyro-caserne/socle';
import { aujourdhuiParis } from '#lib/aujourdhui.ts';
import { dispositionPdf } from '#lib/server/disposition-pdf.ts';
import type { RequestHandler } from './$types';

// Le PDF d'une publication (son id), seulement pour qui peut lire son mur ; jamais mis en cache partagé.
// `?telecharger=1` : le même fichier, à enregistrer plutôt qu'à afficher.
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.acteur) error(401, 'Connexion requise');
	if (!/^\d+$/.test(params.id)) error(404, 'PDF inconnu');
	try {
		const { nom, donnees } = await pdfDePublication(locals.base, locals.basePhotos, locals.acteur, Number(params.id), aujourdhuiParis());
		return new Response(donnees as Uint8Array<ArrayBuffer>, {
			headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': dispositionPdf(nom, url.searchParams.has('telecharger') ? 'attachment' : 'inline'), 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }
		});
	} catch (erreur) {
		if (erreur instanceof RefusDroit) error(403, 'PDF non accessible');
		if (erreur instanceof DonneeInvalide) error(404, 'PDF inconnu');
		throw erreur;
	}
};
