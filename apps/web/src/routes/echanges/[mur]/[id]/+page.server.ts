import { error, fail, isActionFailure, redirect } from '@sveltejs/kit';
import { asc } from 'drizzle-orm';
import { epingler, equipe, lirePublication, modifierPublication, notifierModification, relancer, suiviPublication, supprimerPublication } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { erreurLecture, exigerActeur, texteMentionne, type Reponse } from '#lib/server/formulaire-mur.ts';
import { enArrierePlan } from '#lib/server/notifier.ts';
import { gestes, surPublication } from '#lib/server/gestes-mur.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const acteur = exigerActeur(locals);
	if (!/^\d+$/.test(params.id)) error(404, 'Cette publication n’existe plus');
	const id = Number(params.id);
	try {
		const maintenant = maintenantParis();
		const lu = await lirePublication(locals.base, acteur, id, maintenant);
		const p = lu.publication;
		if (p.cle !== params.mur) error(404, 'Cette publication n’existe plus');
		// Le suivi : pour l'auteur, les modérateurs et, pour le planning, qui a le droit de le suivre, s'il y a une annonce à prendre en compte,
		// un événement ou un sondage nominatif.
		const suivi = p.droits.suivre && (p.priseDeConnaissance || p.evenement || p.sondage?.nominatif) ? await suiviPublication(locals.base, acteur, id, maintenant.slice(0, 10), maintenant) : null;
		// Les équipes, pour nommer les convoqués.
		const equipes = Array.isArray(p.evenement?.convoques) ? await locals.base.select({ id: equipe.id, nom: equipe.nom }).from(equipe).orderBy(asc(equipe.ordreRotation)) : [];
		return { ...lu, suivi, equipes };
	} catch (erreur) {
		erreurLecture(erreur);
	}
};

// Le retour d'un geste de gestion va au bloc « Gérer la publication », près de ses boutons.
async function dansGerer(geste: ReturnType<typeof surPublication>) {
	const fait = await geste;
	if (isActionFailure(fait)) return fail<Reponse>(fait.status, { ...(fait.data ?? {}), cible: 'gerer' });
	return { ...fait, cible: 'gerer' };
}

export const actions: Actions = {
	...gestes,
	// Depuis le bloc Suivi : les convoqués sans réponse sont relancés (le socle vérifie tout).
	relancer: (r) =>
		surPublication(r, async (acteur, id) => {
			const n = await relancer(r.locals.base, acteur, id, maintenantParis());
			return `Relance envoyée à ${n} ${n > 1 ? 'personnes' : 'personne'}.`;
		}),
	// « Gérer la publication », en bas de sa page, pour qui en a le droit (le socle vérifie tout). Leurs retours s'y affichent.
	fermerCommentaires: (r) => dansGerer(gestes.fermerCommentaires(r)),
	epingler: (r) =>
		dansGerer(
			surPublication(r, async (acteur, id, f) => {
				const oui = f.get('oui') === '1';
				await epingler(r.locals.base, acteur, id, oui, maintenantParis());
				return oui ? 'Publication épinglée.' : 'Épingle retirée.';
			})
		),
	modifier: (r) =>
		dansGerer(
			surPublication(r, async (acteur, id, f) => {
				await modifierPublication(r.locals.base, acteur, id, { texte: texteMentionne(f) }, maintenantParis());
				// Une mention ajoutée prévient qui ne l'a pas encore été.
				enArrierePlan(r.locals, () => notifierModification(r.locals.base, id, maintenantParis()));
				return 'Publication modifiée.';
			})
		),
	// Grave : « Je confirme » d'abord. Supprimée, sa page n'existe plus : retour au mur, qui le dit.
	supprimer: async (r) => {
		if ((await r.request.clone().formData()).get('confirmation') !== 'oui') return fail<Reponse>(400, { cible: 'supprimer', message: 'Cochez « Je confirme » pour supprimer la publication.' });
		const fait = await surPublication(r, async (acteur, id) => {
			await supprimerPublication(r.locals.base, r.locals.basePhotos, acteur, id, maintenantParis());
			return 'Publication supprimée.';
		});
		if (isActionFailure(fait)) return fait;
		redirect(303, `/echanges/${r.params.mur}?supprimee`);
	}
};
