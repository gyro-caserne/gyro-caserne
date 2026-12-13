import { fail, redirect } from '@sveltejs/kit';
import { couper, DonneeInvalide, mesNotifications, RefusDroit, SUJETS, suivreEquipe } from '@gyro-caserne/socle';
import { NOMS_SUJETS } from '#lib/notifications/sujets.ts';
import { aujourdhuiParis, maintenantParis } from '#lib/aujourdhui.ts';
import { exigerActeur } from '#lib/server/formulaire-mur.ts';
import type { Actions, PageServerLoad } from './$types';

// Moi → Notifications : les urgences du centre (chef, adjoint), ce téléphone, « Tout couper », et ce qui est coupé. Le super administrateur n'a ni murs ni messagerie.
export const load: PageServerLoad = async ({ locals }) => {
	const acteur = exigerActeur(locals);
	if (acteur.type !== 'personne') redirect(303, '/moi');
	return { clePublique: locals.clePublique ?? null, ...(await mesNotifications(locals.base, acteur, aujourdhuiParis())) };
};

async function changer(locals: App.Locals, lieu: string, oui: boolean, succes: string) {
	const acteur = exigerActeur(locals);
	try {
		await couper(locals.base, acteur, lieu, oui, maintenantParis());
	} catch (erreur) {
		if (erreur instanceof DonneeInvalide || erreur instanceof RefusDroit) return fail(400, { message: 'Ce réglage n’existe plus.' });
		throw erreur;
	}
	return { succes };
}

export const actions: Actions = {
	toutCouper: async ({ locals, request }) => {
		const oui = (await request.formData()).get('oui') === '1';
		return changer(locals, 'tout', oui, oui ? 'Plus rien ne sonne au téléphone.' : 'Les notifications sonnent à nouveau.');
	},
	// Les urgences du centre (chef, adjoint) : `oui` = les recevoir.
	urgences: async ({ locals, request }) => {
		const recevoir = (await request.formData()).get('oui') === '1';
		return changer(locals, 'urgences', !recevoir, recevoir ? 'Les urgences du centre sonnent à nouveau.' : 'Les urgences du centre ne sonnent plus.');
	},
	// Les nouvelles demandes adressées à ses rôles, aussi par e-mail : `oui` = les recevoir.
	courriel: async ({ locals, request }) => {
		const recevoir = (await request.formData()).get('oui') === '1';
		return changer(locals, 'courriel', !recevoir, recevoir ? 'Les nouvelles demandes arrivent aussi par e-mail.' : 'Plus d’e-mail pour les nouvelles demandes.');
	},
	// Un sujet : `oui` = au téléphone ; sans `oui`, dans la cloche seulement.
	sujet: async ({ locals, request }) => {
		const f = await request.formData();
		const sujet = SUJETS.find((x) => x === f.get('sujet'));
		if (!sujet) return fail(400, { message: 'Ce réglage n’existe plus.' });
		const telephone = f.get('oui') === '1';
		return changer(locals, sujet, !telephone, `${NOMS_SUJETS[sujet].libelle}, ${telephone ? 'de nouveau au téléphone' : 'dans la cloche seulement'}.`);
	},
	// Le renfort polyvalent : `oui` = les murs de l'équipe sonnent.
	suivreEquipe: async ({ locals, request }) => {
		const acteur = exigerActeur(locals);
		const f = await request.formData();
		const id = Number(f.get('equipe'));
		const oui = f.get('oui') === '1';
		try {
			if (!Number.isInteger(id) || id < 1) throw new DonneeInvalide('Équipe inconnue');
			await suivreEquipe(locals.base, acteur, id, oui, maintenantParis());
		} catch (erreur) {
			if (erreur instanceof DonneeInvalide || erreur instanceof RefusDroit) return fail(400, { message: 'Ce réglage n’existe plus.' });
			throw erreur;
		}
		const nom = (await mesNotifications(locals.base, acteur, aujourdhuiParis())).renfort?.find((e) => e.id === id)?.nom ?? 'L’équipe';
		return { succes: `${nom}, ${oui ? 'ses murs sonnent sur votre téléphone' : 'ses murs ne sonnent plus'}.` };
	},
	reactiver: async ({ locals, request }) => {
		const lieu = (await request.formData()).get('lieu');
		return changer(locals, typeof lieu === 'string' ? lieu : '', false, 'Réactivé.');
	}
};
