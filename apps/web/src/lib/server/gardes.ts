import centre from '$centre';
import { joursTouches, recalculerGardes, type PeriodePlanning as Periode } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';

// Après un fait écrit qui change les présents d'une garde (vacances, aptitude, statut, équipe, semaines, fête, été, publication, réglage,
// agent ajouté, fichier de l'effectif) : l'armement des 7 prochains jours est recalculé après la réponse (décision 0052).
// `periodes` : celles touchées (ou tirées du résultat) ; toute la fenêtre sans elles. Hors de la fenêtre, le socle ne lit rien.
export async function etRecalculer<T>(locals: App.Locals, travail: Promise<T>, periodes?: Periode[] | ((r: T) => Periode[] | undefined)): Promise<T> {
	const r = await travail;
	const touchees = typeof periodes === 'function' ? periodes(r) : periodes;
	// Un échec se lit au journal sous son nom, jamais avec les données de la requête.
	const tache = recalculerGardes(locals.base, maintenantParis(), centre.astreinte, touchees).catch((erreur) => console.error('Armement des gardes non recalculé', erreur instanceof Error ? erreur.name : typeof erreur));
	locals.enArrierePlan?.(tache);
	return r;
}

// Les jours d'une période en jours (vacances, aptitude) : de la veille au lendemain, pour couvrir les nuits.
export const jours = (debut: string, fin: string | null) => joursTouches(debut, fin ?? '2999-12-30');
