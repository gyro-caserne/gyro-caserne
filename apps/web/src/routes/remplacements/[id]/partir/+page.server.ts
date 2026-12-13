import { error, redirect } from '@sveltejs/kit';
import centre from '$centre';
import { demandeVue, DonneeInvalide, partirApresDemande, RefusDroit } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { exigerConnecte, refus } from '#lib/server/remplacements.ts';
import type { Actions, PageServerLoad } from './$types';

const idDe = (brut: string) => (/^\d{1,9}$/.test(brut) ? Number(brut) : 0);
const texte = (brut: unknown) => (typeof brut === 'string' ? brut : null);

// Une demande de remplacement restée sans preneur devient une demande au chef (décision 0058) : le motif, puis l'envoi.
export const load: PageServerLoad = async ({ locals, params }) => {
	const acteur = exigerConnecte(locals);
	const id = idDe(params.id);
	try {
		const lue = await demandeVue(locals.base, acteur, id, maintenantParis(), centre.astreinte);
		if ('reduite' in lue || !lue.demande.gestes.partir) redirect(303, `/remplacements/${id}`);
		return { id, texte: lue.demande.texte };
	} catch (erreur) {
		if (erreur instanceof DonneeInvalide) error(404, 'Demande introuvable');
		if (erreur instanceof RefusDroit) error(403, erreur.message);
		throw erreur;
	}
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const acteur = exigerConnecte(locals);
		const f = await request.formData();
		let id: number;
		try {
			id = await partirApresDemande(locals.base, acteur, idDe(params.id), { raison: texte(f.get('raison')), precision: texte(f.get('precision')) }, maintenantParis(), centre.astreinte);
		} catch (erreur) {
			return refus(erreur);
		}
		redirect(303, `/remplacements/${id}?envoyee`);
	}
};
