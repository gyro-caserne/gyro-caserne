import { fail } from '@sveltejs/kit';
import centre from '$centre';
import { deciderRenfort, DonneeInvalide, proposerRenfort, RefusDroit, retirerRenfort } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { exigerConnecte } from './remplacements.ts';

// Les gestes de la carte d'une garde non armée (décision 0052), sur l'accueil et dans Remplacements.
const idDe = (brut: FormDataEntryValue | null) => (typeof brut === 'string' && /^\d{1,9}$/.test(brut) ? Number(brut) : 0);
const momentDe = (brut: FormDataEntryValue | null) => (typeof brut === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(brut) ? brut : '');
type Requete = { locals: App.Locals; request: Request };

async function geste(locals: App.Locals, request: Request, faire: (f: FormData) => Promise<unknown>, succes: string) {
	exigerConnecte(locals);
	const f = await request.formData();
	// `cible` : le retour s'affiche sur la carte, pas ailleurs sur la page.
	try {
		await faire(f);
	} catch (erreur) {
		if (erreur instanceof RefusDroit || erreur instanceof DonneeInvalide) return fail(erreur instanceof RefusDroit ? 403 : 400, { cible: 'garde' as const, message: erreur.message.endsWith('.') ? erreur.message : `${erreur.message}.` });
		throw erreur;
	}
	return { cible: 'garde' as const, succes };
}

export const gestesGardes = {
	peuxVenir: ({ locals, request }: Requete) => geste(locals, request, (f) => proposerRenfort(locals.base, locals.acteur!, momentDe(f.get('debut')), maintenantParis(), centre.astreinte), 'C’est noté. Le chef de garde va confirmer ou décliner, vous serez prévenu.'),
	confirmerRenfort: ({ locals, request }: Requete) => geste(locals, request, (f) => deciderRenfort(locals.base, locals.acteur!, idDe(f.get('id')), true, maintenantParis(), centre.astreinte), 'Renfort confirmé. L’agent est prévenu.'),
	declinerRenfort: ({ locals, request }: Requete) => geste(locals, request, (f) => deciderRenfort(locals.base, locals.acteur!, idDe(f.get('id')), false, maintenantParis(), centre.astreinte), 'Renfort décliné. L’agent est prévenu.'),
	retirerRenfort: ({ locals, request }: Requete) => geste(locals, request, (f) => retirerRenfort(locals.base, locals.acteur!, idDe(f.get('id')), maintenantParis(), centre.astreinte), 'Vous ne venez plus en renfort. Le chef de garde est prévenu.')
};
