import type { Base } from './base.ts';
import type { Acteur } from './droits.ts';
import { DonneeInvalide } from './erreurs.ts';
import { libelleMention, mentionsDe, reecrireMentions } from './mentions.ts';
import { accesMur, agentsDuJour, estMembre, lecturesAgents, refusMur, type Appartenances } from './murs.ts';

// Qui l'on peut mentionner sur un mur, et qui peut mentionner tout le mur (décision 0056).

export const MENTIONS_MAX = 20;

// Voit le mur : ses membres, et le chef de centre et l'adjoint, qui voient tous les murs d'agents.
export const voitLeMur = (a: Appartenances, cle: string) => estMembre(a, cle) || (a.fiche && a.ouverts === null && a.tous);

// @tous : le chef de centre, l'adjoint, et le rapporteur sur le mur de son comité. Jamais le super administrateur (sans fiche).
export function peutMentionnerTous(a: Appartenances, cle: string): boolean {
	if (!a.fiche || a.ouverts !== null) return false;
	const comite = /^comite:(\d+)$/.exec(cle)?.[1];
	return a.tous || (comite !== undefined && a.rapporteur.has(Number(comite)));
}

const lireQuiVoit = async (base: Base, cle: string, aujourdhui: string) => {
	const [agents, affectations, tenues] = await base.batch(lecturesAgents(base, aujourdhui, true));
	return agentsDuJour([agents, affectations, tenues], aujourdhui).filter((x) => voitLeMur(x.a, cle));
};

// Les personnes à proposer quand on tape @ sur ce mur : celles qui le voient, sans soi, par nom ; et si l'acteur peut écrire @tous.
// Deux lectures : les murs de l'acteur (déjà lus par l'en-tête de la page), puis les agents du jour.
export async function personnesDuMur(base: Base, acteur: Acteur, cle: string, aujourdhui: string): Promise<{ personnes: { id: number; prenom: string; nom: string }[]; tous: boolean }> {
	const { appartenances } = await accesMur(base, acteur, cle, aujourdhui, 'lire');
	const moi = acteur.type === 'personne' ? acteur.id : 0;
	const personnes = (await lireQuiVoit(base, cle, aujourdhui))
		.filter((x) => x.id !== moi)
		.map((x) => ({ id: x.id, prenom: x.prenom, nom: x.nom }))
		.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
	return { personnes, tous: peutMentionnerTous(appartenances, cle) };
}

// À l'écriture d'un texte (publication, modification, commentaire) : chaque mention vise une personne qui voit le mur, @tous
// seulement pour qui y a droit, 20 personnes au plus ; le libellé est réécrit avec son vrai nom. Sans mention, aucune lecture.
export async function exigerMentions(base: Base, texte: string, cle: string, appartenances: Appartenances, aujourdhui: string): Promise<string> {
	const { ids, tous } = mentionsDe(texte);
	if (ids.length === 0 && !tous) return texte;
	if (tous && !peutMentionnerTous(appartenances, cle)) throw refusMur(cle, 'moderer', 'Seuls le chef de centre, son adjoint et le rapporteur du comité mentionnent tout le mur');
	if (ids.length > MENTIONS_MAX) throw new DonneeInvalide(`${MENTIONS_MAX} mentions au plus`);
	const voient = ids.length === 0 ? [] : await lireQuiVoit(base, cle, aujourdhui);
	return reecrireMentions(texte, (_, id) => {
		if (id === 'tous') return '@[tous](tous)';
		const p = voient.find((x) => x.id === id);
		if (!p) throw new DonneeInvalide('Mention invalide');
		return `@[${libelleMention(`${p.prenom} ${p.nom}`)}](${p.id})`;
	});
}
