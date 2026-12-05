import { aLeDroit, droitsDe, enTeteDe, peutAttribuerQuelqueChose, resumeErreur } from '@gyro-caserne/socle';
import { aujourdhuiParis, maintenantParis } from '#lib/aujourdhui.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	const { acteur, base } = locals;
	// Relue seule (sans recharger la page) après une page qui marque des notifications lues.
	depends('app:cloche');
	const maintenant = maintenantParis();
	const aujourdhui = maintenant.slice(0, 10);
	// « Réglages » : super administrateur, ou gestion des listes ou des comités du centre.
	const peutReglages = acteur === null ? false : acteur.type === 'super' || (await peutReglerLeCentre(base, acteur, aujourdhui));
	// « Nominations » : dès qu'il y a au moins une responsabilité à attribuer.
	const peutNominations = acteur === null ? false : await peutAttribuerQuelqueChose(base, acteur, aujourdhui);
	// La cloche : les notifications non lues, les messages signalés pour qui modère (super administrateur compris)
	// les demandes de réservation à trancher pour qui gère et les remplacements à valider pour les chefs ; le visage de « Moi » ;
	// la version de l'écusson du centre (null sans écusson : l'en-tête reste comme avant) ; la pastille d'Échanges,
	// les messages non lus, ensuite suivis toutes les 30 s par la page ; une ligne pour les nouveautés du suivi du centre (chef, adjoint). Une requête.
	const { cloche, visage, ecusson, nonLus, suivi, exterieur, valideur, compteRemplacements } = acteur === null ? { ...SANS_EN_TETE, cloche: 0, visage: null } : await lireEnTete(base, acteur, aujourdhui, maintenant);
	// Une personne extérieure n'a Caserne que pour réserver. Ses droits sont déjà lus (Réglages) : pas de requête de plus.
	const caserne = !exterieur || (acteur !== null && (await droitsDe(base, acteur, aujourdhui)).some((d) => d.droit === 'RESERVER'));
	return {
		affichage: locals.affichage,
		connecte: acteur !== null,
		estPersonne: acteur?.type === 'personne',
		// Retraité, réserve citoyenne : ni planning, ni remplacements, ni ce qui sert aux agents du centre.
		exterieur,
		// Chef d'équipe, de centre ou adjoint : « Remplacements » dit aussi « à valider ».
		valideur,
		// « Remplacements » dans Moi et dans Planning : les demandes à répondre et à valider, lues avec la cloche.
		compteRemplacements,
		caserne,
		// Qui regarde, pour les fêtes déjà vues sur ce navigateur.
		qui: acteur === null ? '' : acteur.type === 'personne' ? `p${acteur.id}` : 'super',
		peutReglages,
		peutNominations,
		cloche,
		visage,
		ecusson,
		nonLus,
		// Le suivi du centre (chef, adjoint, super administrateur) : ses nouveautés, nul pour qui n'y a pas accès.
		suivi
	};
};

async function peutReglerLeCentre(base: App.Locals['base'], acteur: NonNullable<App.Locals['acteur']>, aujourdhui: string) {
	const centre = { type: 'centre' } as const;
	return (await aLeDroit(base, acteur, 'GERER_LISTES', centre, aujourdhui)) || (await aLeDroit(base, acteur, 'GERER_COMITES', centre, aujourdhui));
}

const SANS_EN_TETE = { ecusson: null, nonLus: 0, suivi: null, exterieur: false, valideur: false, compteRemplacements: { aRepondre: 0, aValider: 0 } };

// Une panne passagère de la base ne doit pas faire tomber toutes les pages : la cloche et la pastille restent muettes.
async function lireEnTete(base: App.Locals['base'], acteur: NonNullable<App.Locals['acteur']>, aujourdhui: string, maintenant: string) {
	try {
		const e = await enTeteDe(base, acteur, aujourdhui, maintenant);
		// Le suivi du centre ne compte que pour une ligne, quel que soit le nombre de ses nouveautés.
		return { cloche: e.nonLues + e.remplacementsAValider + e.signalements + e.aTrancher + (e.suivi ? 1 : 0), visage: e.visage, ecusson: e.ecusson, nonLus: e.nonLus, suivi: e.suivi, exterieur: e.exterieur, valideur: e.valideur, compteRemplacements: { aRepondre: e.remplacementsARepondre, aValider: e.remplacementsAValider } };
	} catch (erreur) {
		console.error('Cloche illisible', resumeErreur(erreur));
		return { ...SANS_EN_TETE, cloche: 0, visage: null };
	}
}
