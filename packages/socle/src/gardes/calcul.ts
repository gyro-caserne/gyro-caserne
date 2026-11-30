import { ajouterJours } from '../dates.ts';
import { armement, postesDe, type Poste } from '../armement.ts';
import { validesLe } from '../aptitudes.ts';
import { equipeLe } from '../planning/annee.ts';
import { equipeAuMoment, type Periode } from '../planning/calendrier.ts';
import { dansLaSemaine, enVacances, heuresDe } from '../planning/plages.ts';
import { engagements, sansEngagement, type Contexte } from '../remplacements/contexte.ts';
import { chevauche, reunir, soustraire, tranchesDe } from '../remplacements/tranches.ts';

// L'armement des gardes des 7 prochains jours (décision 0052), sans base : pour chaque tranche (nuit, 24 h), les morceaux où les
// présents ne changent pas, armés ou non, ce qui manque au témoin et qui peut venir en renfort. Calculé à l'écriture, jamais à l'affichage.

// `presents` : les agents comptés ; `candidats` : qui peut venir (seulement pour un morceau non armé).
export type Morceau = Periode & { arme: boolean; manque: Poste[]; presents: number[]; candidats: number[] };
export type TrancheGarde = Periode & { equipeId: number; morceaux: Morceau[] };

// La fenêtre : de maintenant à la fin du septième jour (aujourd'hui compris).
export const fenetreGardes = (maintenant: string): Periode => ({ debut: maintenant.slice(0, 16), fin: `${ajouterJours(maintenant.slice(0, 10), 7)}T00:00` });

// Les tranches de la fenêtre qui touchent l'une de ces périodes (toutes sans `touche`).
export function gardesDe(ctx: Contexte, touche?: Periode[]): TrancheGarde[] {
	const fenetre = fenetreGardes(ctx.maintenant);
	const dansFenetre = (p: Periode) => chevauche(p, fenetre) && (!touche || touche.some((t) => chevauche(t, p)));
	const semaines = ctx.semaines.filter((s) => s.periodes.some(dansFenetre) || (s.imposees ?? []).some(dansFenetre));
	if (semaines.length === 0) return [];
	// Rangés une fois : affectations et aptitudes par personne.
	const affectations = new Map<number, Contexte['affectations']>();
	for (const a of ctx.affectations) affectations.set(a.personneId, [...(affectations.get(a.personneId) ?? []), a]);
	const aptitudes = new Map<number, Contexte['aptitudes']>();
	for (const a of ctx.aptitudes) aptitudes.set(a.personneId, [...(aptitudes.get(a.personneId) ?? []), a]);
	const operationnels = new Set(ctx.agents.filter((a) => a.statut === 'operationnel').map((a) => a.id));
	// Les remplacements conclus : qui cède, qui prend.
	const cede = new Map<number, Periode[]>();
	const prend = new Map<number, Periode[]>();
	for (const d of ctx.demandes)
		if (d.etat === 'conclue' && (d.genre === 'remplacement' || d.genre === 'echange'))
			for (const e of engagements(d)) {
				const m = e.prend ? prend : cede;
				m.set(e.personneId, [...(m.get(e.personneId) ?? []), e.periode]);
			}
	const confirmes = ctx.renforts.filter((r) => r.etat === 'confirme');
	const postesLus = new Map<string, Set<Poste>>();
	const postes = (id: number, date: string) => {
		const cle = `${id} ${date}`;
		let p = postesLus.get(cle);
		if (!p) postesLus.set(cle, (p = postesDe(ctx.niveaux, validesLe(aptitudes.get(id) ?? [], date))));
		return p;
	};
	const tranches: TrancheGarde[] = [];
	for (const s of semaines) {
		const heures = reunir([...s.periodes, ...(s.imposees ?? []).map(({ debut, fin }) => ({ debut, fin }))]);
		// Les heures de chacun cette semaine : l'équipe, l'été publié, les fêtes.
		const deBase = new Map<number, Periode[]>();
		// Les plages d'été de la semaine, triées une fois : chacun les relisait toutes.
		const plages = ctx.plages.filter((p) => dansLaSemaine(s, p));
		for (const a of ctx.agents) {
			const h = heuresDe(s, equipeLe(affectations.get(a.id) ?? [], s.debut), a.id, plages);
			if (h.length > 0) deBase.set(a.id, h);
		}
		for (const t of tranchesDe(heures, ctx.reglages(Number(s.debut.slice(0, 4))))) {
			if (!dansFenetre(t)) continue;
			const date = t.debut.slice(0, 10);
			const dans = (ps: Periode[]) => ps.filter((p) => chevauche(p, t)).map((p) => ({ debut: p.debut > t.debut ? p.debut : t.debut, fin: p.fin < t.fin ? p.fin : t.fin }));
			// Qui est là, et quand, dans la tranche. Un agent en vacances ce jour-là ne compte pas.
			const presence = new Map<number, Periode[]>();
			const engages = new Set<number>();
			for (const id of new Set([...deBase.keys(), ...prend.keys(), ...confirmes.map((r) => r.personneId)])) {
				const siennes = dans(deBase.get(id) ?? []);
				const prises = dans(prend.get(id) ?? []);
				const renforts = dans(confirmes.filter((r) => r.personneId === id));
				if (siennes.length + prises.length + renforts.length > 0) engages.add(id);
				// Ses heures, celles qu'il a prises et ses renforts, moins celles qu'il a cédées.
				const la = soustraire(reunir([...siennes, ...prises, ...renforts]), dans(cede.get(id) ?? []));
				if (la.length > 0 && operationnels.has(id) && !enVacances(ctx.vacances, id, t)) presence.set(id, la);
			}
			// Les bornes où la liste change : les morceaux.
			const bornes = [...new Set([t.debut, t.fin, ...[...presence.values()].flat().flatMap((p) => [p.debut, p.fin])])].sort();
			const morceaux: Morceau[] = [];
			for (let i = 0; i + 1 < bornes.length; i++) {
				const m = { debut: bornes[i]!, fin: bornes[i + 1]! };
				const presents = [...presence].filter(([, ps]) => ps.some((p) => p.debut <= m.debut && m.fin <= p.fin)).map(([id]) => id).sort((a, b) => a - b);
				const avant = morceaux.at(-1);
				if (avant && avant.presents.join() === presents.join()) {
					avant.fin = m.fin;
					continue;
				}
				const r = armement(ctx.temoin.postes, presents.map((id) => ({ id, postes: postes(id, date) })));
				morceaux.push({ ...m, arme: r.arme, manque: r.manque, presents, candidats: [] });
			}
			for (const m of morceaux) {
				if (m.arme) continue;
				// Qui peut venir : opérationnel, ni d'astreinte sur la tranche, ni en vacances, ni engagé (demande, renfort), et qui comble une place.
				// Les tests les moins coûteux d'abord.
				m.candidats = ctx.agents
					.filter((a) => operationnels.has(a.id) && !engages.has(a.id) && m.manque.some((p) => postes(a.id, date).has(p)))
					.filter((a) => !enVacances(ctx.vacances, a.id, m) && sansEngagement(ctx, a.id, [m]) && !ctx.renforts.some((r) => r.personneId === a.id && chevauche(r, m)))
					.map((a) => a.id);
			}
			tranches.push({ ...t, equipeId: equipeAuMoment(s, t.debut), morceaux });
		}
	}
	return tranches;
}
