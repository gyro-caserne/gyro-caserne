import { error } from '@sveltejs/kit';
import { DonneeInvalide, pdfDePublication, RefusDroit } from '@gyro-caserne/socle';
import { aujourdhuiParis } from '#lib/aujourdhui.ts';
import type { RequestHandler } from './$types';

// « inline » : le téléphone l'ouvre dans sa visionneuse. Le nom simple, sans accent, pour les navigateurs qui ignorent filename*.
export function dispositionPdf(nom: string): string {
	const fichier = `${nom}.pdf`;
	const simple = fichier.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|["\\]/g, '_');
	const encode = encodeURIComponent(fichier).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
	return `inline; filename="${simple}"; filename*=UTF-8''${encode}`;
}

// Le PDF d'une publication (son id), seulement pour qui peut lire son mur ; jamais mis en cache partagé.
export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.acteur) error(401, 'Connexion requise');
	if (!/^\d+$/.test(params.id)) error(404, 'PDF inconnu');
	try {
		const { nom, donnees } = await pdfDePublication(locals.base, locals.basePhotos, locals.acteur, Number(params.id), aujourdhuiParis());
		return new Response(donnees as Uint8Array<ArrayBuffer>, {
			headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': dispositionPdf(nom), 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }
		});
	} catch (erreur) {
		if (erreur instanceof RefusDroit) error(403, 'PDF non accessible');
		if (erreur instanceof DonneeInvalide) error(404, 'PDF inconnu');
		throw erreur;
	}
};
