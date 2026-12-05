import centre from '$centre';
import { planningDe } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { anneeDe, connecte, ouRefus } from '#lib/server/planning.ts';
import type { PageServerLoad } from './$types';
import type { FormatFeuille } from '#lib/planning/impression.ts';

// L'année à afficher au centre : la même lecture que la vue Année, réduite à ce qui s'imprime (rien de personnel).
export const load: PageServerLoad = async ({ locals, url }) => {
	const { acteur, base } = connecte(locals);
	const maintenant = maintenantParis().slice(0, 16);
	const aujourdhui = maintenant.slice(0, 10);
	// A4 par défaut, A3 par l'adresse (?format=a3) : le partage de la page garde le choix.
	const format: FormatFeuille = url.searchParams.get('format') === 'a3' ? 'a3' : 'a4';
	const p = await ouRefus(planningDe(base, acteur, anneeDe(url), maintenant, centre.astreinte), 'Le planning est réservé aux agents du centre.');
	if (!p.publiee) return { publiee: false as const, annee: p.annee, aujourdhui, format };
	// Une fête du centre peut être coupée en plusieurs plages d'astreinte : recousue en une ligne.
	const imposees: { nom: string; debut: string; fin: string | null; equipeId: number }[] = [];
	for (const i of p.semaines.flatMap((s) => s.imposees ?? [])) {
		const avant = imposees.at(-1);
		if (avant && avant.nom === i.nom && avant.equipeId === i.equipeId && avant.fin === i.debut) avant.fin = i.fin;
		else imposees.push({ nom: i.nom, debut: i.debut, fin: i.fin, equipeId: i.equipeId });
	}
	const fetes = [
		...imposees,
		...(p.fetes.noel === null ? [] : [{ nom: 'Garde de Noël', debut: `${p.annee}-12-25T12:00`, fin: null, equipeId: p.fetes.noel }]),
		...(p.fetes.nouvelAn === null ? [] : [{ nom: 'Garde du Nouvel An', debut: `${p.annee}-12-31T23:00`, fin: null, equipeId: p.fetes.nouvelAn }])
	];
	return {
		publiee: true as const,
		annee: p.annee,
		aujourdhui,
		format,
		// Le numéro suit l'ordre du roulement : il se lit sur une feuille en noir et blanc.
		equipes: p.equipes.map((e, i) => ({ id: e.id, numero: i + 1, nom: e.nom, couleur: e.couleur })),
		semaines: p.semaines.map((s) => ({ debut: s.debut, numero: s.numero, equipeId: s.equipeId, changee: s.changee })),
		fetes,
		manoeuvres: p.manoeuvres.map((m) => ({ debut: m.debut, theme: m.theme, convoques: m.convoques }))
	};
};
