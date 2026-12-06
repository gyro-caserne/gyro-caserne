import { and, eq } from 'drizzle-orm';
import type { Base } from './base.ts';
import type { Acteur } from './droits.ts';
import { DonneeInvalide } from './erreurs.ts';
import { texte as texteObligatoire } from './commun.ts';
import { libelleMention, mentionsDe, reecrireMentions, type IdMention } from './mentions.ts';
import { accesMur, agentsDuJour, estMembre, lecturesAgents, refusMur, type Appartenances } from './murs.ts';
import { mentionTous } from './schema.ts';

// Qui l'on peut mentionner sur un mur, et qui peut mentionner tout le mur (décision 0056).

export const MENTIONS_MAX = 20;

// Voit le mur : ses membres, et le chef de centre et l'adjoint, qui voient tous les murs d'agents.
export const voitLeMur = (a: Appartenances, cle: string) => estMembre(a, cle) || (a.fiche && a.ouverts === null && a.tous);

// @tous sans limite : le chef de centre, l'adjoint, et le rapporteur sur le mur de son comité. Jamais le super administrateur (sans fiche).
export function peutMentionnerTous(a: Appartenances, cle: string): boolean {
	if (!a.fiche || a.ouverts !== null) return false;
	const comite = /^comite:(\d+)$/.exec(cle)?.[1];
	return a.tous || (comite !== undefined && a.rapporteur.has(Number(comite)));
}

// @tous par le droit MENTIONNER_TOUS, un par jour, sur un mur où l'on publie (Le centre est au chef et à l'adjoint seuls) :
// tous ces murs pour un rôle tenu pour le centre, celui de l'équipe pour un rôle tenu pour une équipe.
export function mentionneTousParDroit(a: Appartenances, cle: string): boolean {
	if (!a.fiche || a.ouverts !== null || !estMembre(a, cle) || (cle === 'centre' && !a.tous)) return false;
	const equipe = /^equipe:(\d+)$/.exec(cle)?.[1];
	return a.tousParDroit.centre || (equipe !== undefined && a.tousParDroit.equipes.has(Number(equipe)));
}

export const DEJA_PREVENU = 'Tout le mur déjà prévenu aujourd’hui';

const traceDuJour = (base: Base, personneId: number, aujourdhui: string) => base.select({ jour: mentionTous.jour }).from(mentionTous).where(and(eq(mentionTous.personneId, personneId), eq(mentionTous.jour, aujourdhui)));

// La trace d'un @tous compté, à écrire dans le même envoi que le texte. De deux envois simultanés, la clé n'en laisse passer qu'un (avecLimiteTous).
export const traceTous = (base: Base, personneId: number, maintenant: string) => base.insert(mentionTous).values({ personneId, jour: maintenant.slice(0, 10), le: maintenant });

export async function avecLimiteTous<T>(ecrire: Promise<T>): Promise<T> {
	try {
		return await ecrire;
	} catch (erreur) {
		for (let e: unknown = erreur; e instanceof Error; e = e.cause) if (/UNIQUE constraint failed: mention_tous/.test(e.message)) throw new DonneeInvalide(DEJA_PREVENU);
		throw erreur;
	}
}

const quiVoit = (lus: Parameters<typeof agentsDuJour>[0], cle: string, aujourdhui: string) => agentsDuJour(lus, aujourdhui).filter((x) => voitLeMur(x.a, cle));

const lireQuiVoit = async (base: Base, cle: string, aujourdhui: string) => {
	const [agents, affectations, tenues] = await base.batch(lecturesAgents(base, aujourdhui, true));
	return quiVoit([agents, affectations, tenues], cle, aujourdhui);
};

const enFrancais = new Intl.Collator('fr');

// Les personnes à proposer quand on tape @ sur ce mur : celles qui le voient, sans soi, par nom ; et si l'acteur peut écrire @tous
// (par le droit, s'il ne l'a pas déjà fait aujourd'hui).
// Deux lectures : les murs de l'acteur (déjà lus par l'en-tête de la page), puis les agents du jour et sa trace du jour. Refusé à une personne d'un
// profil extérieur : la liste nominative des agents n'est pas pour elle (elle peut être mentionnée, pas en chercher).
export async function personnesDuMur(base: Base, acteur: Acteur, cle: string, aujourdhui: string): Promise<{ personnes: { id: number; prenom: string; nom: string }[]; tous: boolean }> {
	const { appartenances } = await accesMur(base, acteur, cle, aujourdhui, 'lire');
	if (appartenances.ouverts !== null) throw refusMur(cle, 'lire', 'Suggestions réservées aux agents');
	const moi = acteur.type === 'personne' ? acteur.id : 0;
	const [agents, affectations, tenues, trace] = await base.batch([...lecturesAgents(base, aujourdhui, true), traceDuJour(base, moi, aujourdhui)]);
	const personnes = quiVoit([agents, affectations, tenues], cle, aujourdhui)
		.filter((x) => x.id !== moi)
		.map((x) => ({ id: x.id, prenom: x.prenom, nom: x.nom }))
		.sort((a, b) => enFrancais.compare(a.nom, b.nom) || enFrancais.compare(a.prenom, b.prenom));
	return { personnes, tous: peutMentionnerTous(appartenances, cle) || (mentionneTousParDroit(appartenances, cle) && trace.length === 0) };
}

// À l'écriture d'un texte (publication, modification, commentaire) : chaque mention vise une personne qui voit le mur, @tous
// seulement pour qui y a droit, 20 personnes au plus ; le libellé est réécrit avec son vrai nom. Sans mention, aucune lecture.
// `ancien` : le texte avant une modification ; ses mentions (même identifiant) restent telles quelles, sans contrôle ni compte.
// `compte` : un @tous nouveau écrit par le droit MENTIONNER_TOUS, à tracer (traceTous) avec le texte.
export async function exigerMentions(base: Base, acteur: Acteur, texte: string, cle: string, appartenances: Appartenances, aujourdhui: string, ancien = ''): Promise<{ texte: string; compte: boolean }> {
	const gardees = new Map<IdMention, string>();
	reecrireMentions(ancien, (nom, id) => {
		gardees.set(id, `@[${nom}](${id})`);
		return '';
	});
	const { ids, tous } = mentionsDe(texte);
	if (ids.length > MENTIONS_MAX) throw new DonneeInvalide(`${MENTIONS_MAX} mentions au plus`);
	const nouvelles = ids.filter((id) => !gardees.has(id));
	if (nouvelles.length === 0 && (!tous || gardees.has('tous'))) return { texte: reecrireMentions(texte, (nom, id) => gardees.get(id) ?? `@[${nom}](${id})`), compte: false };
	const compte = tous && !gardees.has('tous') && !peutMentionnerTous(appartenances, cle);
	if (compte && (acteur.type !== 'personne' || !mentionneTousParDroit(appartenances, cle))) throw refusMur(cle, 'moderer', TOUS_REFUSE);
	if (compte && acteur.type === 'personne' && (await traceDuJour(base, acteur.id, aujourdhui)).length > 0) throw new DonneeInvalide(DEJA_PREVENU);
	const voient = nouvelles.length === 0 ? [] : await lireQuiVoit(base, cle, aujourdhui);
	const ecrit = reecrireMentions(texte, (_, id) => {
		const deja = gardees.get(id);
		if (deja) return deja;
		if (id === 'tous') return '@[tous](tous)';
		const p = voient.find((x) => x.id === id);
		if (!p) throw new DonneeInvalide('Mention invalide');
		return `@[${libelleMention(`${p.prenom} ${p.nom}`)}](${p.id})`;
	});
	return { texte: ecrit, compte };
}

export const TOUS_REFUSE = 'Vous ne pouvez pas mentionner tout ce mur';

// Une marge pour les mentions, écrites plus longues qu'on ne les voit : la limite technique du texte enregistré.
const MARGE_MENTIONS = 2000;

// Le texte d'une publication ou d'un commentaire : obligatoire, ses mentions contrôlées (exigerMentions), sa longueur comptée
// sur ce que l'agent voit (« @Julie Martin »), comme le compteur de l'écran ; le texte enregistré garde une limite technique.
export async function exigerTexteMentions(base: Base, acteur: Acteur, valeur: unknown, libelle: string, max: number, cle: string, appartenances: Appartenances, aujourdhui: string, ancien = ''): Promise<{ texte: string; compte: boolean }> {
	const propre = texteObligatoire(valeur, libelle, max + MARGE_MENTIONS);
	const ecrit = await exigerMentions(base, acteur, propre, cle, appartenances, aujourdhui, ancien);
	const vu = reecrireMentions(ecrit.texte, (nom) => `@${nom}`);
	if (vu.length > max || ecrit.texte.length > max + MARGE_MENTIONS) throw new DonneeInvalide(`${libelle} trop long`);
	return ecrit;
}
