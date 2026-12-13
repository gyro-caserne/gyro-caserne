import { fail, redirect } from '@sveltejs/kit';
import centre from '$centre';
import { gardesARejoindre, rejoindreGarde } from '@gyro-caserne/socle';
import { existeAParis } from '@gyro-caserne/socle/dates';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { ouRefus } from '#lib/server/planning.ts';
import { exigerConnecte, refus } from '#lib/server/remplacements.ts';
import type { Actions, PageServerLoad } from './$types';

const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const moment = (brut: unknown) => (typeof brut === 'string' && MOMENT.test(brut) ? brut : null);
const QUART = 15 * 60_000;
const decaler = (m: string, ms: number) => new Date(Date.parse(`${m}:00Z`) + ms).toISOString().slice(0, 16);

// Les débuts de « quelques heures » : au quart d'heure, à venir, dans la garde, avec au moins la plus courte des durées avant sa fin.
// Sans les heures qui n'existent pas (passage à l'heure d'été).
function debutsDe(garde: { debut: string; fin: string }, maintenant: string, plusCourte: number): string[] {
	const apres = new Date(Math.floor(Date.parse(`${maintenant}:00Z`) / QUART) * QUART + QUART).toISOString().slice(0, 16);
	const debuts: string[] = [];
	for (let d = garde.debut > apres ? garde.debut : apres; decaler(d, plusCourte * 3_600_000) <= garde.fin; d = decaler(d, QUART)) if (existeAParis(d)) debuts.push(d);
	return debuts;
}

// Rejoindre une garde (renfort polyvalent) : la liste des gardes des 7 jours, toutes équipes, puis, la garde choisie (?garde=),
// la durée : toute la garde, quelques heures ou un créneau. Sans accord : le chef de garde est prévenu.
export const load: PageServerLoad = async ({ locals, url }) => {
	const acteur = exigerConnecte(locals);
	if (acteur.type !== 'personne') redirect(303, '/remplacements');
	const maintenant = maintenantParis().slice(0, 16);
	const { gardes, durees } = await ouRefus(gardesARejoindre(locals.base, acteur, maintenant), 'Réservé au renfort polyvalent.');
	const choisie = gardes.find((g) => g.debut === url.searchParams.get('garde')) ?? null;
	return { maintenant, gardes, durees, choisie, debuts: choisie ? debutsDe(choisie, maintenant, Math.min(...durees)) : [] };
};

export const actions: Actions = {
	// `debut` et `fin`, ou `debut` et `heures` (quelques heures).
	rejoindre: async ({ locals, request }) => {
		const acteur = exigerConnecte(locals);
		const f = await request.formData();
		const debut = moment(f.get('debut'));
		const heures = Number(f.get('heures'));
		const fin = f.has('heures') ? (debut && Number.isInteger(heures) && heures > 0 && heures <= 24 ? decaler(debut, heures * 3_600_000) : null) : moment(f.get('fin'));
		try {
			await rejoindreGarde(locals.base, acteur, { debut, fin }, maintenantParis(), centre.astreinte);
		} catch (erreur) {
			return refus(erreur);
		}
		redirect(303, '/remplacements?fait=rejoint');
	}
};
