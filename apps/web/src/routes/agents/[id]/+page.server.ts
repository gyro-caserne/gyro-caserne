import { error, fail } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import {
	affecterEquipe,
	anciennete,
	PALIERS_PAR_DEFAUT,
	reglageAnciennete,
	peutEcrireAPersonne,
	aptitudesEtListe,
	donnerAptitude,
	oterAptitude,
	attributionsDe,
	ceQueJePeuxAttribuer,
	changerStatut,
	dateDEffacement,
	DonneeInvalide,
	effacerAgent,
	equipe,
	estChefDeCentre,
	ficheAgent,
	grade,
	modifierFiche,
	profil,
	retirerEquipe,
	STATUTS_OPERATIONNELS,
	type Acteur,
	type FicheAgent
} from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { finir, nommer, terminer } from '#lib/server/actions-attribution.ts';
import { echec, exigerGestion, lireFormulaire, type Reponse } from '#lib/server/formulaire-agent.ts';
import type { Actions, PageServerLoad } from './$types';
import { etRecalculer, jours } from '#lib/server/gardes.ts';

async function lireFiche(locals: App.Locals, brut: string) {
	const { acteur, aujourdhui } = await exigerGestion(locals);
	const id = /^\d+$/.test(brut) ? Number(brut) : NaN;
	try {
		if (Number.isNaN(id)) throw new DonneeInvalide('Personne inconnue');
		return { acteur, aujourdhui, id, fiche: await ficheAgent(locals.base, acteur, id, aujourdhui) };
	} catch (erreur) {
		if (erreur instanceof DonneeInvalide) error(404, 'Agent introuvable');
		throw erreur;
	}
}

// Mêmes règles que le socle : la raison s'affiche à la place des formulaires.
async function raisonDeProtection(locals: App.Locals, acteur: Acteur, fiche: FicheAgent, aujourdhui: string): Promise<string | null> {
	if (fiche.effaceLe) return `Données effacées le ${fiche.effaceLe.split('-').reverse().join('/')}. Cette fiche ne se modifie plus.`;
	if (fiche.protection === null || acteur.type === 'super') return null;
	if (fiche.protection === 'chef') return 'Seul un super administrateur modifie la fiche du chef de centre.';
	if (await estChefDeCentre(locals.base, acteur.id, aujourdhui)) return null;
	return 'Seuls le chef de centre ou un super administrateur modifient la fiche d’un adjoint.';
}

// « Écrire » par la messagerie : si l'on y a accès, et que la personne y est (ce n'est donc pas soi). Une requête d'une ligne.
function peutEcrire(locals: App.Locals, acteur: Acteur, id: number, aujourdhui: string): Promise<boolean> {
	return peutEcrireAPersonne(locals.base, acteur, id, aujourdhui);
}

export const load: PageServerLoad = async ({ locals, params }) => {
	const { acteur, aujourdhui, fiche } = await lireFiche(locals, params.id);
	const { base } = locals;
	const [[grades, profils, equipes, reglage], aptitudes] = await Promise.all([
		base.batch([
			base.select({ id: grade.id, libelle: grade.libelle }).from(grade).orderBy(asc(grade.ordre)),
			base.select({ id: profil.id, nom: profil.nom, typePersonne: profil.typePersonne }).from(profil).orderBy(asc(profil.id)),
			base.select({ id: equipe.id, nom: equipe.nom }).from(equipe).where(eq(equipe.active, 1)).orderBy(asc(equipe.ordreRotation)),
			base.select({ paliers: reglageAnciennete.paliers }).from(reglageAnciennete)
		]),
		aptitudesEtListe(base, acteur, fiche.id, aujourdhui)
	]);
	const paliers = reglage[0] ? (JSON.parse(reglage[0].paliers) as number[]) : PALIERS_PAR_DEFAUT;
	return {
		aujourdhui,
		fiche,
		// L'ancienneté de service, d'après l'engagement SPV et les paliers du centre (décision 0047).
		anciennete: anciennete(fiche.engagementSpv, fiche.entreeCentre, aujourdhui, paliers),
		raison: await raisonDeProtection(locals, acteur, fiche, aujourdhui),
		ecrire: await peutEcrire(locals, acteur, fiche.id, aujourdhui),
		// Un agent parti : le jour où la nuit effacera ses données (inconnu s'il est parti avant que l'appli note la date).
		effacementPrevu: fiche.statut === 'parti' && !fiche.effaceLe && fiche.partiLe ? dateDEffacement(fiche.partiLe) : null,
		grades,
		profils,
		equipes,
		statuts: [...STATUTS_OPERATIONNELS],
		attributions: await attributionsDe(base, acteur, fiche.id, aujourdhui),
		aptitudes: aptitudes.siennes,
		aptitudesDuCentre: aptitudes.liste,
		// On ne nomme pas une personne partie. Les équipes : celle de la personne d'abord, c'est le choix le plus probable.
		peutAttribuer:
			fiche.statut === 'parti'
				? []
				: (await ceQueJePeuxAttribuer(base, acteur, aujourdhui)).map((r) => ({
						...r,
						perimetres: [...r.perimetres].sort((a, b) => Number(b.id === fiche.equipe?.id && b.type === 'equipe') - Number(a.id === fiche.equipe?.id && a.type === 'equipe'))
					}))
	};
};

// Seuls les rôles en cours ou à venir de cette fiche : un identifiant d'une autre personne est refusé.
const rolesDeLaFiche = (base: App.Locals['base'], acteur: Acteur, id: number, aujourdhui: string) => async (attributionId: number) => {
	const { enCours, aVenir } = await attributionsDe(base, acteur, id, aujourdhui);
	return [...enCours, ...aVenir].some((a) => a.id === attributionId);
};

const PHRASES_APTITUDE: Record<string, string> = {
	'Aptitude inconnue': 'Choisissez une aptitude de la liste.',
	'Expiration avant l’obtention': 'La date d’expiration doit suivre la date d’obtention.'
};

// Les aptitudes : donner (ou corriger ses dates), ôter.
// Après un refus, `valeurs` rend au formulaire ce qui a été saisi.
async function geste(locals: App.Locals, brut: string, faire: (acteur: Acteur, id: number) => Promise<unknown>, message: string, valeurs?: Record<string, string>) {
	const { acteur, id } = await lireFiche(locals, brut);
	try {
		await faire(acteur, id);
	} catch (erreur) {
		if (erreur instanceof DonneeInvalide) return fail(400, { message: PHRASES_APTITUDE[erreur.message] ?? (erreur.message.startsWith('Date invalide') ? 'Indiquez une date valide.' : `${erreur.message}.`), bloc: 'aptitudes', ...(valeurs && { valeurs }) });
		throw erreur;
	}
	return { succes: true, message, bloc: 'aptitudes' };
}

export const actions: Actions = {
	aptitude: async ({ locals, params, request }) => {
		const formulaire = await request.formData();
		const valeurs = { aptitudeId: String(formulaire.get('aptitudeId') ?? ''), obtenueLe: String(formulaire.get('obtenueLe') ?? ''), expireLe: String(formulaire.get('expireLe') ?? '') };
		return geste(
			locals,
			params.id,
			(acteur, id) => etRecalculer(locals, donnerAptitude(locals.base, acteur, id, { aptitudeId: Number(valeurs.aptitudeId), obtenueLe: valeurs.obtenueLe, expireLe: valeurs.expireLe || null }, maintenantParis()), (r) => [...jours(valeurs.obtenueLe, valeurs.expireLe || null), ...(r.avant ? jours(r.avant.obtenueLe, r.avant.expireLe) : [])]),
			'Aptitude enregistrée',
			valeurs
		);
	},

	oterAptitude: async ({ locals, params, request }) => {
		const formulaire = await request.formData();
		const aptitudeId = Number(formulaire.get('aptitudeId'));
		return geste(locals, params.id, (acteur, id) => etRecalculer(locals, oterAptitude(locals.base, acteur, id, aptitudeId, maintenantParis())), 'Aptitude retirée');
	},

	fiche: async ({ locals, params, request }) => {
		const { acteur, aujourdhui, id, fiche } = await lireFiche(locals, params.id);
		const { champs, erreurs, valeurs } = lireFormulaire(await request.formData());
		if (Object.keys(erreurs).length > 0) return fail<Reponse>(400, { erreurs, valeurs });
		const { equipeId: _equipe, profilId, ...autres } = champs;
		// Passer à un profil extérieur (un retraité) fait quitter l'équipe et les rôles : rien sans confirmation explicite.
		if (profilId != null && profilId !== fiche.profil?.id && fiche.profil?.typePersonne !== 'exterieur') {
			const [vise] = await locals.base.select({ type: profil.typePersonne }).from(profil).where(eq(profil.id, profilId));
			if (vise?.type === 'exterieur' && valeurs.passage !== 'oui') return fail<Reponse>(400, { erreurs: { passage: 'Cochez « Je confirme » pour changer de profil.' }, valeurs });
		}
		try {
			// Un changement de profil peut faire quitter l'équipe (passage à un profil extérieur) : les gardes sont recalculées.
			const ecrit = modifierFiche(locals.base, acteur, id, { ...autres, ...(profilId != null && { profilId }) }, aujourdhui, locals.superAdmins, { basePhotos: locals.basePhotos, maintenant: maintenantParis() });
			await (profilId != null && profilId !== fiche.profil?.id ? etRecalculer(locals, ecrit) : ecrit);
		} catch (erreur) {
			return echec(erreur, { valeurs });
		}
		// Le bloc de la page reste ouvert après l'enregistrement.
		const bloc = ['prenom', 'nom', 'email', 'telephone', 'naissance'].some((c) => c in valeurs) ? 'identite' : 'parcours';
		return { succes: true, message: 'Fiche enregistrée', bloc };
	},

	// « Part à la retraite, reste dans l'appli », depuis « Départ du centre » : le même passage à un profil extérieur qu'au bloc
	// Parcours (confirmé, mêmes suites, rien d'effacé, refusé au chef et à l'adjoint par le socle).
	retraite: async ({ locals, params, request }) => {
		const { acteur, aujourdhui, id, fiche } = await lireFiche(locals, params.id);
		const formulaire = await request.formData();
		const brut = String(formulaire.get('profilId') ?? '');
		const valeurs = { retraiteProfilId: brut };
		if (fiche.profil?.typePersonne === 'exterieur' || fiche.statut === 'parti') return fail<Reponse>(400, { bloc: 'depart', message: 'Ce passage ne vaut que pour un agent du centre.' });
		const [vise] = /^\d+$/.test(brut) ? await locals.base.select({ type: profil.typePersonne }).from(profil).where(eq(profil.id, Number(brut))) : [];
		if (vise?.type !== 'exterieur') return fail<Reponse>(400, { bloc: 'depart', erreurs: { retraiteProfil: 'Choisissez un profil extérieur.' }, valeurs });
		if (formulaire.get('confirmation') !== 'oui') return fail<Reponse>(400, { bloc: 'depart', erreurs: { retraite: 'Cochez « Je confirme » pour le passage à la retraite.' }, valeurs });
		try {
			await etRecalculer(locals, modifierFiche(locals.base, acteur, id, { profilId: Number(brut) }, aujourdhui, locals.superAdmins, { basePhotos: locals.basePhotos, maintenant: maintenantParis() }));
		} catch (erreur) {
			return echec(erreur, { bloc: 'depart', valeurs }, { 'Le chef de centre et son adjoint restent agents': 'retraite', 'Profil inconnu': 'retraiteProfil' });
		}
		// Le nouveau profil se lit dans le bloc « Profil », qui s'ouvre.
		return { succes: true, message: 'Passage à la retraite enregistré', bloc: 'parcours' };
	},

	equipe: async ({ locals, params, request }) => {
		const { acteur, aujourdhui, id } = await lireFiche(locals, params.id);
		const brut = String((await request.formData()).get('equipeId') ?? '');
		if (brut !== 'aucune' && !/^\d+$/.test(brut)) return fail<Reponse>(400, { erreurs: { equipeId: 'Choix inconnu' } });
		const equipeId = brut === 'aucune' ? null : Number(brut);
		try {
			if (equipeId === null) await etRecalculer(locals, retirerEquipe(locals.base, acteur, id, aujourdhui));
			else await etRecalculer(locals, affecterEquipe(locals.base, acteur, id, equipeId, aujourdhui, aujourdhui));
		} catch (erreur) {
			if (erreur instanceof DonneeInvalide && erreur.message === 'Aucune équipe en cours') return { succes: true, message: 'Aucune équipe à retirer.', bloc: 'equipe' };
			return echec(erreur, { valeurs: { equipeId: brut } });
		}
		return { succes: true, message: 'Équipe enregistrée', bloc: 'equipe' };
	},

	statut: async ({ locals, params, request }) => {
		const { acteur, id, fiche } = await lireFiche(locals, params.id);
		const formulaire = await request.formData();
		const statut = STATUTS_OPERATIONNELS.find((s) => s === formulaire.get('statut'));
		const valeurs = { statut: String(formulaire.get('statut') ?? '') };
		if (!statut) return fail<Reponse>(400, { erreurs: { statut: 'Choix inconnu' }, valeurs });
		// Le départ efface des données : rien sans confirmation explicite.
		if (statut === 'parti' && formulaire.get('confirmation') !== 'oui')
			return fail<Reponse>(400, { erreurs: { confirmation: 'Cochez « Je confirme » pour déclarer le départ.' }, valeurs });
		try {
			await etRecalculer(locals, changerStatut(locals.base, locals.basePhotos, acteur, id, statut, maintenantParis()));
		} catch (erreur) {
			return echec(erreur, { valeurs });
		}
		// Une personne extérieure n'a pas « Équipe et statut » : son départ et son retour se font dans « Départ du centre ».
		return { succes: true, message: 'Statut enregistré', bloc: statut === 'parti' || fiche.profil?.typePersonne === 'exterieur' ? 'depart' : 'equipe' };
	},

	// Sur demande de l'agent parti : définitif, rien sans confirmation explicite.
	effacer: async ({ locals, params, request }) => {
		const { acteur, id } = await lireFiche(locals, params.id);
		if ((await request.formData()).get('confirmation') !== 'oui') return fail<Reponse>(400, { erreurs: { effacement: 'Cochez « Je confirme » pour effacer ses données.' } });
		try {
			await effacerAgent(locals.base, acteur, id, maintenantParis(), locals.superAdmins);
		} catch (erreur) {
			return echec(erreur, { bloc: 'effacement' }, {});
		}
		return { succes: true, message: 'Données effacées', bloc: 'depart' };
	},

	attribuer: async ({ locals, params, request }) => {
		const { acteur, aujourdhui, id } = await lireFiche(locals, params.id);
		return nommer({ base: locals.base, acteur, aujourdhui, formulaire: await request.formData(), cible: 'attribuer' }, id);
	},

	terminer: async ({ locals, params, request }) => {
		const { acteur, aujourdhui, id } = await lireFiche(locals, params.id);
		return terminer({ base: locals.base, acteur, aujourdhui, formulaire: await request.formData() }, rolesDeLaFiche(locals.base, acteur, id, aujourdhui));
	},

	finir: async ({ locals, params, request }) => {
		const { acteur, aujourdhui, id } = await lireFiche(locals, params.id);
		return finir({ base: locals.base, acteur, aujourdhui, formulaire: await request.formData() }, rolesDeLaFiche(locals.base, acteur, id, aujourdhui));
	}
};
