import { json } from '@sveltejs/kit';
import { appliquerOperation, type Operation } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { exigerGestion } from '#lib/server/formulaire-agent.ts';
import { lireJson, pasDuJson, refus } from '#lib/server/fichier-effectif.ts';
import type { RequestHandler } from './$types';
import { etRecalculer } from '#lib/server/gardes.ts';

const QUI_CHANGENT_LES_GARDES = ['ajouter', 'modifier', 'equipe', 'statut', 'aptitude'];

// Une opération de l'aperçu ; le socle vérifie sa forme.
export const POST: RequestHandler = async ({ locals, request }) => {
	const { acteur } = await exigerGestion(locals);
	const corps = await lireJson(request);
	if (corps === undefined) return pasDuJson();
	const { operation, nouvelles } = (typeof corps === 'object' && corps !== null ? corps : {}) as { operation?: Operation; nouvelles?: Record<number, number> };
	try {
		const ecrit = appliquerOperation(locals.base, locals.basePhotos, acteur, operation as Operation, nouvelles as Record<number, number>, maintenantParis(), locals.superAdmins);
		// Une opération qui change les présents d'une garde : les gardes sont recalculées.
		return json(await (QUI_CHANGENT_LES_GARDES.includes(operation?.type ?? '') ? etRecalculer(locals, ecrit) : ecrit));
	} catch (erreur) {
		return refus(erreur);
	}
};
