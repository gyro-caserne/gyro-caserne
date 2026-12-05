import { redirect } from '@sveltejs/kit';
import centre from '$centre';
import { accueilDe, astreinteDe, apercusDesMurs, fetesPourMoi, lienPriseOuvert, prenomDe, relevesDe, vueMeteo } from '@gyro-caserne/socle';
import { aujourdhuiParis, maintenantParis } from '#lib/aujourdhui.ts';
import { aNePasManquerDe } from '#lib/server/a-faire.ts';
import { gestes } from '#lib/server/gestes-mur.ts';
import { gestesGardes } from '#lib/server/gestes-gardes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { acteur, base } = locals;
	if (!acteur) redirect(303, '/connexion');
	const aujourdhui = aujourdhuiParis();
	const maintenant = maintenantParis().slice(0, 16);
	const [accueil, prenom, aNePasManquer, { anniversaire, monPalier, paliers }, astreinte, releves] = await Promise.all([
		accueilDe(base, acteur, url.searchParams.get('casquette'), aujourdhui, maintenant, centre.astreinte),
		prenomDe(base, acteur),
		aNePasManquerDe(base, acteur),
		// Son anniversaire, son palier d'ancienneté et ceux des collègues : un batch, la lecture des anniversaires.
		fetesPourMoi(base, acteur, aujourdhui),
		acteur.type === 'personne' ? astreinteDe(base, acteur, maintenant, centre.astreinte) : null,
		// La météo et la vigilance du centre (relevés de la tâche planifiée).
		relevesDe(base, maintenant)
	]);
	// Une casquette inconnue ou non tenue dans l'adresse : l'adresse sans elle.
	if (url.searchParams.has('casquette') && accueil.choisie !== url.searchParams.get('casquette')) {
		const propre = new URLSearchParams(url.searchParams);
		propre.delete('casquette');
		redirect(303, `/${propre.size ? `?${propre}` : ''}`);
	}
	// Les nouveautés montrent la pastille de leur mur : lue seulement s'il y en a.
	const apercus = aNePasManquer.nouveautes.length > 0 ? await apercusDesMurs(base, acteur, aujourdhuiParis()) : [];
	const nouveautes = aNePasManquer.nouveautes.map((n) => {
		const m = apercus.find((x) => x.cle === n.cle);
		return { ...n, icone: m?.icone ?? null, couleur: m?.couleur ?? null, numero: m?.numero ?? null };
	});
	const priseOuverte = astreinte !== null && lienPriseOuvert(astreinte.debut, maintenant, astreinte.releve);
	return { prenom, ...accueil, aNePasManquer: { ...aNePasManquer, nouveautes }, anniversaire, monPalier, paliers, aujourdhui, astreinte, priseOuverte, maintenant, meteo: vueMeteo(centre.departement ? releves : { ...releves, vigilance: null }, aujourdhui, centre.departementNom ?? centre.departement) };
};

// « À ne pas manquer » : prise de connaissance et réponse à un événement sur place. Le socle vérifie les droits.
export const actions: Actions = {
	prendreConnaissance: ({ locals, request }) => gestes.prendreConnaissance({ locals, params: {}, request }),
	repondre: ({ locals, request }) => gestes.repondre({ locals, params: {}, request }),
	// La carte d'une garde non armée : venir en renfort, confirmer ou décliner, se retirer.
	...gestesGardes
};
