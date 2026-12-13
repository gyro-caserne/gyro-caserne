import { fail, redirect } from '@sveltejs/kit';
import centre from '$centre';
import { partirSansRemplacant, pourDemanderCourt } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { ouRefus } from '#lib/server/planning.ts';
import { exigerConnecte, refus } from '#lib/server/remplacements.ts';
import type { Actions, PageServerLoad } from './$types';

const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const moment = (brut: unknown) => (typeof brut === 'string' && MOMENT.test(brut) ? brut : null);
const texte = (brut: unknown) => (typeof brut === 'string' ? brut : null);

// Partir sans remplaçant (décision 0058) : le choix de la durée, puis, pour un créneau ou quelques heures, un seul écran (heures et motif).
// Les gardes passent par le parcours des remplacements (/remplacements/demander?mode=partir). ?duree=creneau ou court.
export const load: PageServerLoad = async ({ locals, url }) => {
	const acteur = exigerConnecte(locals);
	if (acteur.type !== 'personne') redirect(303, '/remplacements');
	const q = url.searchParams;
	const duree = q.get('duree') === 'creneau' ? ('creneau' as const) : q.get('duree') === 'court' ? ('court' as const) : null;
	// Les débuts possibles de quelques heures : pour la proposer au choix, et pour l'écran des heures.
	const lu = await ouRefus(pourDemanderCourt(locals.base, acteur, maintenantParis().slice(0, 16), centre.astreinte), 'Réservé aux agents du centre.');
	return { duree, debuts: lu.debuts, durees: lu.durees };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const acteur = exigerConnecte(locals);
		const f = await request.formData();
		const raison = texte(f.get('raison'));
		const precision = texte(f.get('precision'));
		let id: number;
		try {
			if (f.get('duree') === 'court') {
				const debut = moment(f.get('debut'));
				if (!debut) return fail(400, { message: 'Choisissez l’heure de début.' });
				id = await partirSansRemplacant(locals.base, acteur, { court: { debut, duree: Number(f.get('heures')) }, raison, precision }, maintenantParis(), centre.astreinte);
			} else {
				const debut = moment(f.get('debut'));
				const fin = moment(f.get('fin'));
				if (!debut || !fin) return fail(400, { message: 'Indiquez le début et la fin.', debut: debut ?? '', fin: fin ?? '' });
				id = await partirSansRemplacant(locals.base, acteur, { creneau: { debut, fin }, raison, precision }, maintenantParis(), centre.astreinte);
			}
		} catch (erreur) {
			return refus(erreur);
		}
		redirect(303, `/remplacements/${id}?envoyee`);
	}
};
