import { error, fail } from '@sveltejs/kit';
import {
	archiverResponsabilite,
	DonneeInvalide,
	DROITS,
	estDroitDuCentre,
	estDroitPouvoir,
	estSansEffet,
	iconeDuRole,
	listerResponsabilites,
	MODELES,
	modifierResponsabilite,
	recoitPossible,
	restaurerResponsabilite,
	roleCourt,
	zonesPrevenues,
	type Droit
} from '@gyro-caserne/socle';
import { postesDuRole } from '#lib/nommer/postes.ts';
import { actionsNommerApres } from '#lib/server/actions-nommer.ts';
import { lireQuiFaitQuoi } from '#lib/server/qui-fait-quoi.ts';
import { estMessageReglage, phraseReglage } from '#lib/demandes/textes.ts';
import { apercuReglage, reglageDeLaSaisie, saisieDuFormulaire } from '#lib/server/reglage-demandes.ts';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { aujourdhuiParis } from '#lib/aujourdhui.ts';
import { appliquerNiveaux, DOMAINES, niveauxDe, sansDomainesDuCentre, sansDomainesHorsComite, type DomaineId } from '#lib/paquets.ts';
import { accesReglages, attributeurDe, comitesChoix, echec, manque, niveauxChoisis, numero, texte, type Reponse, type Valeurs } from '#lib/server/formulaire-reglages.ts';
import { natureDe } from '../../roles.ts';
import type { Actions, PageServerLoad } from './$types';

type Nature = 'fonction' | 'mission';
type Portee = 'centre' | 'equipe' | 'comite';
const SYSTEME = 'Ce rôle fait partie du système. Ses droits sont fixés, il ne se modifie pas.';

// Le rôle demandé, pour qui gère les rôles ; 404 s'il n'existe pas.
async function lireRole(locals: App.Locals, brut: string) {
	const aujourdhui = aujourdhuiParis();
	const acces = await accesReglages(locals, aujourdhui);
	if (!acces.listes) error(403, 'Accès réservé à qui gère les rôles du centre');
	const id = numero(brut);
	const roles = id === null ? [] : await listerResponsabilites(acces.base, acces.acteur, aujourdhui);
	const role = roles.find((r) => r.id === id);
	if (!role) error(404, 'Rôle introuvable');
	// Le dernier rôle actif tenu pour chaque comité : l'archiver retire leurs cartes de rôle à tous les comités.
	const dernierDeComite = role.portee === 'comite' && role.archiveeLe === null && !roles.some((r) => r.id !== role.id && r.portee === 'comite' && r.archiveeLe === null);
	return { ...acces, aujourdhui, role, dernierDeComite };
}

// Pourquoi la page est en lecture seule, ou null.
function raison(role: Awaited<ReturnType<typeof lireRole>>['role']): string | null {
	if (role.systeme !== null) return SYSTEME;
	if (role.archiveeLe !== null) return 'Ce rôle est archivé. Il ne se modifie plus.';
	if (role.protegee) return 'Ce rôle donne un droit d’administration. Seuls le chef de centre, son adjoint et le super administrateur le modifient.';
	return null;
}

export const load: PageServerLoad = async ({ locals, params, parent, url }) => {
	const { acteur, base, aujourdhui, role, dernierDeComite } = await lireRole(locals, params.id);
	const modele = MODELES.find((m) => m.id === role.modele) ?? null;
	// Le bloc « Titulaires » : qui tient le rôle, et pour qui peut le nommer, les mêmes gestes que Qui fait quoi (un envoi de plus).
	// Et les zones des fiches pour lesquelles il est prévenu d'une anomalie.
	const [qfq, prevenuPour] = role.archiveeLe === null ? await Promise.all([lireQuiFaitQuoi(base, acteur, aujourdhui, (await parent()).peutNominations), zonesPrevenues(base, role.id)]) : [null, []];
	return {
		aujourdhui,
		titulairesDuRole: qfq && { postes: postesDuRole(qfq.vue, role, roleCourt(role.nom)), gestes: qfq.vue.gestes, fiches: qfq.fiches },
		prevenuPour,
		// Juste après « Créer le rôle » : le bloc s'ouvre et demande qui le tiendra.
		nouveau: url.searchParams.has('nouveau'),
		role,
		modele: modele && { id: modele.id, nom: modele.nom, droits: modele.droits },
		comitesChoix: await comitesChoix(base),
		raison: raison(role),
		dernierDeComite,
		// Le bloc « Demandes » : un rôle qui peut en recevoir, ou qui en reçoit encore.
		demandesPossibles: role.demandes !== null || recoitPossible({ typePerimetre: role.portee, systeme: role.systeme, archiveeLe: role.archiveeLe }),
		droitsMetier: DROITS.filter((d) => !estDroitPouvoir(d) && !estSansEffet(d)),
		droitsPouvoir: DROITS.filter(estDroitPouvoir)
	};
};

function valeursDe(formulaire: FormData): Valeurs {
	return {
		nom: texte(formulaire, 'nom') ?? '',
		nature: natureDe(formulaire),
		portee: texte(formulaire, 'portee'),
		attributeur: texte(formulaire, 'attributeur'),
		icone: texte(formulaire, 'icone'),
		// Pour réafficher les choix après un refus.
		niveaux: Object.fromEntries(DOMAINES.flatMap((d) => (texte(formulaire, `niveau-${d.id}`) !== undefined ? [[d.id, texte(formulaire, `niveau-${d.id}`)!]] : []))),
		...(texte(formulaire, 'administration') === 'oui' ? { admin: formulaire.getAll('admin').filter((d): d is string => typeof d === 'string') } : {})
	};
}

// L'icône à enregistrer : celle choisie ; sans icône enregistrée, rien, sauf si un nouveau nom ou une nouvelle portée changerait l'icône affichée.
function iconeAEnregistrer(role: Parameters<typeof iconeDuRole>[0], valeurs: Valeurs): string | undefined {
	if (role.icone !== null) return valeurs.icone || undefined;
	const affichee = iconeDuRole(role);
	if (valeurs.icone && valeurs.icone !== affichee) return valeurs.icone;
	const apres = iconeDuRole({ ...role, nom: (valeurs.nom ?? role.nom).trim(), portee: valeurs.portee || role.portee });
	return apres !== affichee ? affichee : undefined;
}

const pouvoirDe = (droits: Droit[]) => droits.filter(estDroitPouvoir);
const sansPouvoir = (droits: Droit[]) => droits.filter((d) => !estDroitPouvoir(d));

export const actions: Actions = {
	// Nommer, remplacer, finir : les gestes du bloc « Titulaires », pour qui ouvre cette page.
	...actionsNommerApres(({ locals, params }) => lireRole(locals, params.id ?? '')),

	// L'identité (nom, toujours tenu, pour qui, qui nomme, icône) et les niveaux des domaines.
	enregistrer: async ({ locals, params, request }) => {
		const { acteur, base, aujourdhui, role } = await lireRole(locals, params.id);
		const formulaire = await request.formData();
		const valeurs = valeursDe(formulaire);
		const cible = 'role';
		if (role.systeme !== null) return manque(cible, SYSTEME);
		const qui = attributeurDe(valeurs.attributeur);
		if (!qui) return echec(new DonneeInvalide('Attributeur inconnu'), cible, valeurs);
		const actuels = role.droits.map((d) => d.droit as Droit);
		let droits = appliquerNiveaux(actuels, niveauxChoisis(formulaire));
		// Passé à « Un comité », les domaines masqués (suivi, mentions) ne gardent rien.
		if ((valeurs.portee || role.portee) === 'comite') droits = sansDomainesHorsComite(droits);
		// Hors de « Tout le centre », le renfort polyvalent ne garde rien.
		if ((valeurs.portee || role.portee) !== 'centre') droits = sansDomainesDuCentre(droits);
		// Les cases d'administration ne sont envoyées que si l'acteur peut les changer ; sinon, on garde l'existant.
		if (texte(formulaire, 'administration') === 'oui') {
			const cochees = formulaire.getAll('admin').filter((d): d is Droit => typeof d === 'string' && (DROITS as readonly string[]).includes(d));
			droits = [...sansPouvoir(droits), ...pouvoirDe(cochees)];
		}
		const icone = iconeAEnregistrer(role, valeurs);
		// Le réglage des demandes, s'il est dans la page : enregistré avec le reste, dans le même batch.
		const saisie = formulaire.get('demandes') === '1' ? saisieDuFormulaire(formulaire, role.demandes, role.demandesGardees) : null;
		try {
			await modifierResponsabilite(
				base,
				acteur,
				role.id,
				{
					nom: valeurs.nom ?? '',
					...(valeurs.nature ? { nature: valeurs.nature as Nature } : {}),
					...(valeurs.portee ? { portee: valeurs.portee as Portee } : {}),
					...(icone ? { icone } : {}),
					attributeur: qui,
					droits,
					...(saisie ? { demandes: reglageDeLaSaisie(saisie) } : {})
				},
				aujourdhui,
				maintenantParis()
			);
		} catch (erreur) {
			// Un refus du réglage des demandes se dit avec ses mots ; la saisie revient, rien n'est perdu.
			if (erreur instanceof DonneeInvalide && estMessageReglage(erreur.message)) return fail(400, { cible, message: phraseReglage(erreur.message), valeurs, demandes: saisie });
			const refus = echec(erreur, cible, valeurs);
			return saisie ? fail(refus.status, { ...refus.data, demandes: saisie }) : refus;
		}
		return { cible, succes: `Le rôle « ${(valeurs.nom ?? '').trim()} » est enregistré.` } satisfies Reponse;
	},

	// Un domaine, ou tout le rôle (« tout »), comme son modèle.
	revenir: async ({ locals, params, request }) => {
		const { acteur, base, aujourdhui, role, pouvoir } = await lireRole(locals, params.id);
		const formulaire = await request.formData();
		const cible = 'role';
		if (role.systeme !== null) return manque(cible, SYSTEME);
		const modele = MODELES.find((m) => m.id === role.modele);
		if (!modele) return manque(cible, 'Ce rôle n’a pas de modèle.');
		const actuels = role.droits.map((d) => d.droit as Droit);
		const domaine = texte(formulaire, 'domaine');
		let droits: Droit[];
		// Comme à l'écran : seuls les domaines reviennent au niveau du modèle ; salons et droits hors domaine restent.
		const duModele = niveauxDe(modele.droits);
		const numeriques = Object.fromEntries(DOMAINES.flatMap((d) => (typeof duModele[d.id] === 'number' ? [[d.id, duModele[d.id]]] : []))) as Partial<Record<DomaineId, number>>;
		if (domaine === 'tout') {
			// Sans le pouvoir, les droits d'administration restent tels quels.
			// Hors du centre, les droits du centre du modèle ne reviennent pas : ils seraient refusés.
			const permis = role.portee === 'centre' ? modele.droits : modele.droits.filter((x) => !estDroitDuCentre(x));
			droits = [...sansPouvoir(appliquerNiveaux(actuels, numeriques)), ...pouvoirDe(pouvoir ? permis : actuels)];
		} else {
			const d = DOMAINES.find((x) => x.id === domaine);
			if (!d || numeriques[d.id] === undefined) return manque(cible, 'Domaine inconnu.');
			droits = appliquerNiveaux(actuels, { [d.id]: numeriques[d.id] });
		}
		try {
			await modifierResponsabilite(base, acteur, role.id, { droits }, aujourdhui);
		} catch (erreur) {
			return echec(erreur, cible);
		}
		return { cible, succes: domaine === 'tout' ? 'Le rôle est revenu à son modèle.' : 'Le domaine est revenu à son modèle.' } satisfies Reponse;
	},

	// Le détail droit par droit, pour les cas particuliers.
	detail: async ({ locals, params, request }) => {
		const { acteur, base, aujourdhui, role, pouvoir } = await lireRole(locals, params.id);
		const formulaire = await request.formData();
		const cible = 'detail';
		if (role.systeme !== null) return manque(cible, SYSTEME);
		// Un droit sans effet n'est jamais ajouté, même envoyé à la main.
		const envoyes = formulaire.getAll('droits').filter((d): d is string => typeof d === 'string' && !estSansEffet(d as Droit));
		// Une case désactivée ou absente n'est pas envoyée : on garde les droits verrouillés, ceux de pouvoir si l'acteur ne le gère pas, et les droits sans effet.
		const gardes = role.droits.filter((d) => d.verrouille || estSansEffet(d.droit as Droit) || (!pouvoir && estDroitPouvoir(d.droit as Droit))).map((d) => d.droit);
		try {
			await modifierResponsabilite(base, acteur, role.id, { droits: [...new Set([...envoyes, ...gardes])] as Droit[] }, aujourdhui);
		} catch (erreur) {
			return echec(erreur, cible, { droits: envoyes });
		}
		return { cible, succes: 'Les droits sont enregistrés.' } satisfies Reponse;
	},

	// Monter, descendre, retirer ou ajouter une étape : la page revient avec toute la saisie (droits compris), rien n'est enregistré.
	apercu: async ({ locals, params, request }) => {
		const { role } = await lireRole(locals, params.id);
		const formulaire = await request.formData();
		return { cible: 'role', valeurs: valeursDe(formulaire), demandes: apercuReglage(formulaire, role.demandes, role.demandesGardees).demandes };
	},

	archiver: async ({ locals, params, request }) => {
		const { acteur, base, aujourdhui, role } = await lireRole(locals, params.id);
		const formulaire = await request.formData();
		const cible = 'archiver';
		if (texte(formulaire, 'confirmation') !== 'oui') return manque(cible, 'Cochez « Je confirme » pour continuer.');
		try {
			await archiverResponsabilite(base, acteur, role.id, aujourdhui);
		} catch (erreur) {
			return echec(erreur, cible);
		}
		return { cible, succes: 'Le rôle est archivé.' } satisfies Reponse;
	},

	// Confirmé à l'écran par un second appui ; les anciens titulaires ne reviennent pas.
	restaurer: async ({ locals, params }) => {
		const { acteur, base, aujourdhui, role } = await lireRole(locals, params.id);
		const cible = 'restaurer';
		try {
			await restaurerResponsabilite(base, acteur, role.id, aujourdhui);
		} catch (erreur) {
			return echec(erreur, cible);
		}
		return { cible, succes: 'Le rôle est restauré. Nommez de nouveau ses titulaires.' } satisfies Reponse;
	}
};
