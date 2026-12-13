import { fail, redirect } from '@sveltejs/kit';
import centre from '$centre';
import { demanderManoeuvreAuChef, manoeuvresAuChef } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { ouRefus } from '#lib/server/planning.ts';
import { exigerConnecte, refus } from '#lib/server/remplacements.ts';
import type { Actions, PageServerLoad } from './$types';

const entier = (brut: unknown) => (typeof brut === 'string' && /^\d{1,9}$/.test(brut) ? Number(brut) : null);
const texte = (brut: unknown) => (typeof brut === 'string' ? brut : null);

// Quitter une manœuvre où l'on est convoqué, ou demander à en rejoindre une (décision 0058) : un chef décide.
// Sans ?m, la liste des manœuvres ; avec, la demande sur celle-ci. ?depuis=planning : le retour mène au Planning.
export const load: PageServerLoad = async ({ locals, url }) => {
	const acteur = exigerConnecte(locals);
	if (acteur.type !== 'personne') redirect(303, '/remplacements');
	const lu = await ouRefus(manoeuvresAuChef(locals.base, acteur, maintenantParis(), centre.astreinte), 'Réservé aux agents du centre.');
	const m = entier(url.searchParams.get('m'));
	const mienne = lu.miennes.find((x) => x.id === m) ?? null;
	const autre = lu.autres.find((x) => x.id === m) ?? null;
	return { ...lu, choisie: mienne ?? autre, sens: mienne ? ('quitter' as const) : autre ? ('rejoindre' as const) : null, introuvable: m !== null && !mienne && !autre, depuis: url.searchParams.get('depuis') === 'planning' ? ('planning' as const) : null };
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const acteur = exigerConnecte(locals);
		const f = await request.formData();
		const manoeuvreId = entier(f.get('m'));
		const sens = f.get('sens');
		if (manoeuvreId === null || (sens !== 'quitter' && sens !== 'rejoindre')) return fail(400, { message: 'Choisissez une manœuvre.' });
		let id: number;
		try {
			id = await demanderManoeuvreAuChef(locals.base, acteur, { manoeuvreId, sens, raison: texte(f.get('raison')), precision: texte(f.get('precision')) }, maintenantParis(), centre.astreinte);
		} catch (erreur) {
			return refus(erreur);
		}
		redirect(303, `/remplacements/${id}?envoyee`);
	}
};
