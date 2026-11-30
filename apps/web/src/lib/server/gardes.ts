import centre from '$centre';
import { recalculerGardes, type PeriodePlanning as Periode } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { enArrierePlan } from './notifier.ts';

// Après un fait écrit qui change les présents d'une garde (vacances, aptitude, statut, équipe, semaines, fête, été, publication, réglage) :
// l'armement des 7 prochains jours est recalculé après la réponse (décision 0052). `periodes` : celles touchées, toute la fenêtre sans elles.
export async function etRecalculer<T>(locals: App.Locals, travail: Promise<T>, periodes?: Periode[]): Promise<T> {
	const r = await travail;
	enArrierePlan(locals, () => recalculerGardes(locals.base, maintenantParis(), centre.astreinte, periodes));
	return r;
}
