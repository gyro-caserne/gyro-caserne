import { error, json } from '@sveltejs/kit';
import { personnesDuMur } from '@gyro-caserne/socle';
import { aujourdhuiParis } from '#lib/aujourdhui.ts';
import { erreurLecture } from '#lib/server/formulaire-mur.ts';
import type { RequestHandler } from './$types';

// Les personnes à proposer quand on tape @ sur ce mur (celles qui le voient), et le droit d'écrire @tous.
// Lu une fois, à la première frappe de @ dans un formulaire : aucune page ne le charge d'avance.
export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.acteur) error(401, 'Connexion requise');
	try {
		return json(await personnesDuMur(locals.base, locals.acteur, params.mur, aujourdhuiParis()), { headers: { 'cache-control': 'no-store' } });
	} catch (erreur) {
		erreurLecture(erreur);
	}
};
