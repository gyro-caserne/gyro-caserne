import { fail, redirect } from '@sveltejs/kit';
import centre from '$centre';
import { demanderRemplacementCourt, pourDemanderCourt } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { lireDestinataires, lirePour } from '#lib/remplacements/guide.ts';
import { ouRefus } from '#lib/server/planning.ts';
import { exigerConnecte, refus } from '#lib/server/remplacements.ts';
import type { Actions, PageServerLoad } from './$types';

const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const duree = (brut: unknown) => (typeof brut === 'string' && /^[1-4]$/.test(brut) ? Number(brut) : 0);

// Le remplacement court : quelques heures dans son astreinte du jour, ouvert à tous les disponibles d'un geste.
// « Choisir à qui l'envoyer » ouvre l'étape « À qui ? » (etape=qui, debut, duree, mot, pour répété, cocher=aptes, q), « Tout le monde » coché d'office.
// Les collègues libres ne sont lus qu'à cette étape, dans le même lot que les débuts possibles.
export const load: PageServerLoad = async ({ locals, url }) => {
	const acteur = exigerConnecte(locals);
	if (acteur.type !== 'personne') redirect(303, '/remplacements');
	const q = url.searchParams;
	const aptes = q.get('cocher') === 'aptes';
	const debut = q.get('debut') ?? '';
	const qui = (q.get('etape') === 'qui' || aptes) && MOMENT.test(debut);
	const lu = await ouRefus(pourDemanderCourt(locals.base, acteur, maintenantParis().slice(0, 16), centre.astreinte, qui ? { debut, duree: duree(q.get('duree')) } : null), 'Réservé aux agents du centre.');
	const { pour, choisis } = lirePour(q.getAll('pour'), lu.candidats, aptes);
	return { ...lu, debut, etape: lu.plage ? ('qui' as const) : ('plage' as const), duree: duree(q.get('duree')), pour: pour ?? (choisis.length > 0 ? null : 'tous'), choisis, recherche: q.get('q') ?? '', mot: q.get('mot') ?? '', message: qui && !lu.plage ? 'Ce début n’est plus possible. Choisissez de nouveau.' : null };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const acteur = exigerConnecte(locals);
		const f = await request.formData();
		const debut = f.get('debut');
		const mot = f.get('mot');
		if (typeof debut !== 'string' || debut === '') return fail(400, { message: 'Choisissez l’heure de début.' });
		// Sans étape « À qui ? », tout le monde ; avec, il faut un choix.
		const choisis = lireDestinataires(f.getAll('pour'));
		if (choisis === undefined && f.has('qui')) return fail(400, { message: 'Choisissez « Tout le monde » ou des collègues.' });
		let id: number;
		try {
			id = await demanderRemplacementCourt(locals.base, acteur, { debut, duree: duree(f.get('duree')), choisis: choisis ?? null, mot: typeof mot === 'string' ? mot : null }, maintenantParis(), centre.astreinte);
		} catch (erreur) {
			return refus(erreur);
		}
		redirect(303, `/remplacements/${id}?envoyee`);
	}
};
