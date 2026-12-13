import { aNePasManquer, apercusDesMurs, fetesDuJourAuCentre, exigerMessagerie, mursEtAppartenances, RefusDroit, type ApercuMur, type Mur } from '@gyro-caserne/socle';
import { aujourdhuiParis, maintenantParis } from '#lib/aujourdhui.ts';
import { exigerActeur } from '#lib/server/formulaire-mur.ts';
import type { LayoutServerLoad } from './$types';

export type TuileMur = ApercuMur & Pick<Mur, 'nom' | 'type' | 'lectureSeule'> & { nouveautes: number; aConfirmer: number };

// La liste des murs rangée en sections, avec ce qui se passe aujourd'hui au centre et ce qui vient.
export const load: LayoutServerLoad = async ({ locals, url }) => {
	// Lire l'adresse fait relancer ce chargement à chaque navigation : la pastille d'un mur qu'on vient de quitter disparaît.
	const surMessages = url.pathname === '/echanges/messages' || url.pathname.startsWith('/echanges/messages/');
	const acteur = exigerActeur(locals);
	// Les messages ont leur propre chargement : les murs ne sont pas lus.
	if (surMessages) return { messagerie: true, polyvalent: false, avis: null, sections: { centre: null, groupes: [], autres: [], supervision: [] }, aujourdhui: { anniversaires: [], paliers: [], evenement: null }, aVenir: [] };
	const aujourdhui = aujourdhuiParis();
	const [{ murs, appartenances }, apercus, { annonces, evenements, nouveautes }, { anniversaires, paliers }, messagerie] = await Promise.all([
		mursEtAppartenances(locals.base, acteur, aujourdhui),
		apercusDesMurs(locals.base, acteur, aujourdhui),
		aNePasManquer(locals.base, acteur, aujourdhui, maintenantParis()),
		// Les anniversaires et les paliers d'ancienneté du jour, en une requête.
		fetesDuJourAuCentre(locals.base, acteur, aujourdhui),
		exigerMessagerie(locals.base, acteur, aujourdhui).then(
			() => true,
			(erreur) => {
				if (erreur instanceof RefusDroit) return false;
				throw erreur;
			}
		)
	]);

	const tuiles: TuileMur[] = murs.map((m) => ({
		...apercus.find((a) => a.cle === m.cle)!,
		nom: m.nom,
		type: m.type,
		lectureSeule: m.lectureSeule,
		nouveautes: nouveautes.find((n) => n.cle === m.cle)?.nombre ?? 0,
		aConfirmer: annonces.filter((a) => a.cle === m.cle).length
	}));
	const miens = tuiles.filter((t) => t.membre && t.type !== 'centre');
	const comites = miens.filter((t) => t.type === 'comite');
	const calmes = comites.filter((t) => t.nouveautes === 0);
	const replies = calmes.length > 2 ? calmes : [];
	// « Vous n'avez pas répondu » : un événement pas encore commencé (on n'y répond plus ensuite).
	const evenement = evenements.find((e) => e.reponse === null && !e.enCours);

	return {
		// Les filtres « Murs » | « Messages » ne s'affichent qu'à qui a la messagerie.
		messagerie,
		// Le renfort polyvalent (hors chef et adjoint) : les équipes qu'il ne suit pas sont « Autres équipes », pas une supervision.
		polyvalent: appartenances.polyvalent && !appartenances.tous,
		avis: url.searchParams.get('refus') === 'messagerie' ? 'La messagerie n’est pas ouverte à votre profil.' : null,
		sections: {
			centre: tuiles.find((t) => t.type === 'centre') ?? null,
			// Mon équipe, puis Vie du centre, puis mes comités, ceux qui ont du neuf d'abord.
			groupes: [
				...miens.filter((t) => t.type === 'equipe'),
				...miens.filter((t) => t.type === 'vie'),
				...comites.filter((t) => t.nouveautes > 0),
				...calmes.filter((t) => !replies.includes(t))
			],
			autres: replies,
			// Le super administrateur n'est membre d'aucun mur : Vie du centre vient ici pour lui.
			supervision: tuiles.filter((t) => !t.membre && t.type !== 'centre')
		},
		aujourdhui: {
			anniversaires,
			paliers,
			evenement: evenement ? { id: evenement.id, cle: evenement.cle, titre: evenement.titre, debut: evenement.debut } : null
		},
		// Les 3 prochains événements où la personne est convoquée, en cours compris, pour la colonne de droite d'un mur.
		aVenir: evenements.slice(0, 3).map((e) => ({ id: e.id, cle: e.cle, nomMur: e.nomMur, titre: e.titre, debut: e.debut, enCours: e.enCours }))
	};
};
