import { ajouterJours } from '@gyro-caserne/socle/dates';
import { dePlage, texteCreneau, texteTranche, type PeriodePlanning, type SemaineCalculee, type Vacances } from '@gyro-caserne/socle';
import { heure } from '../murs/quand.ts';
import { pluriel } from '../pluriel.ts';
import { dansLaSemaine, finDeSemaine, jourLong } from './dates.ts';

// Les vues de l'onglet Planning, sans affichage : ce qui se passe chaque jour, chaque semaine, chaque mois.

export type Mode = 'moi' | 'equipes';
// `creneau` : un remplacement sur un créneau, dit par ses heures.
// `absent` : parti sans remplaçant, accordé par un chef (décision 0058), dit sans le motif.
export type Remplacement = { debut: string; fin: string; titulaire: string; remplacant: string; moi: 'cede' | 'prend' | null; creneau?: boolean; absent?: boolean };
// Un renfort « Je peux venir » confirmé (décision 0052) : `moi` s'il s'agit de moi.
export type Renfort = { debut: string; fin: string; nom: string; moi: boolean };
export type Donnees = { annee: number; feries: { date: string; nom: string }[]; vacances: Vacances[]; manoeuvres: { id: number; debut: string; theme: string; convoque: boolean }[]; remplacements: Remplacement[]; renforts?: Renfort[]; equipes?: { id: number; nom: string }[] };
export type Repere = { genre: 'ferie' | 'vacances' | 'manoeuvre' | 'fete' | 'remplacement' | 'renfort'; texte: string; date: string };
export const SIGNES: Record<Repere['genre'], string> = { ferie: 'Férié', vacances: 'Vacances', manoeuvre: 'Manœuvre', fete: 'Fête', remplacement: 'Remplacement', renfort: 'Renfort' };

const lendemain = (date: string) => ajouterJours(date, 1);
const contient = (s: SemaineCalculee, moment: string) => s.periodes.some((p) => p.debut <= moment && moment < p.fin);
// Une nuit : elle finit avant midi le lendemain de son début, et se dit le jour où elle commence.
const estNuit = (p: PeriodePlanning) => p.fin <= `${lendemain(p.debut.slice(0, 10))}T12:00`;

function texteRemplacement(r: Remplacement, avecQuand: boolean): string {
	const quand = avecQuand ? `, ${r.creneau ? texteCreneau(r) : texteTranche(r)}` : '';
	if (r.absent) return r.moi === 'cede' ? `je suis indisponible${quand}` : `${r.titulaire} indisponible${quand}`;
	if (r.moi === 'cede') return `${r.remplacant} me remplace${quand}`;
	if (r.moi === 'prend') return `je remplace ${r.titulaire}${quand}`;
	return `${r.remplacant} remplace ${r.titulaire}${quand}`;
}

// Les repères d'une semaine ; en mode « moi », seulement mes manœuvres et mes remplacements.
// `jour` : textes courts, pour une ligne de jour.
export function reperesDe(s: SemaineCalculee, d: Donnees, mode: Mode, jour = false): Repere[] {
	const fin = finDeSemaine(s.debut);
	const liste: Repere[] = [];
	for (const f of d.feries) if (dansLaSemaine(f.date, s.debut)) liste.push({ genre: 'ferie', texte: jour ? f.nom : `${f.nom}, ${jourLong(f.date)}`, date: f.date });
	if (!jour) for (const v of d.vacances) if (v.debut < fin && v.fin >= s.debut) liste.push({ genre: 'vacances', texte: v.nom, date: v.debut });
	for (const m of d.manoeuvres) {
		if (!dansLaSemaine(m.debut, s.debut) || (mode === 'moi' && !m.convoque)) continue;
		liste.push({ genre: 'manoeuvre', texte: jour ? `« ${m.theme} », ${heure(m.debut)}` : `« ${m.theme} », ${jourLong(m.debut)}, ${heure(m.debut)}`, date: m.debut.slice(0, 10) });
	}
	for (const r of d.remplacements) {
		const p = s.periodes.find((x) => x.debut <= r.debut && r.debut < x.fin);
		if (!p || (mode === 'moi' && r.moi === null)) continue;
		// Une plage après minuit va au jour de sa nuit, celui où la nuit est dite.
		liste.push({ genre: 'remplacement', texte: texteRemplacement(r, true), date: (estNuit(p) ? p.debut : r.debut).slice(0, 10) });
	}
	// Les renforts confirmés, rangés à part des plages d'été ; en mode « moi », seulement les miens.
	for (const r of d.renforts ?? []) {
		const p = s.periodes.find((x) => x.debut <= r.debut && r.debut < x.fin);
		if (!p || (mode === 'moi' && !r.moi)) continue;
		liste.push({ genre: 'renfort', texte: `${r.moi ? 'je viens' : `${r.nom} vient`} en renfort, ${texteCreneau(r)}`, date: (estNuit(p) ? p.debut : r.debut).slice(0, 10) });
	}
	// Les fêtes du centre : l'équipe imposée pendant leurs heures, dites au jour où elles commencent.
	for (const i of s.imposees ?? []) {
		const equipe = d.equipes?.find((e) => e.id === i.equipeId)?.nom ?? 'une autre équipe';
		liste.push({ genre: 'fete', texte: jour ? `${i.nom}, ${equipe} ${dePlage(i)}` : `${i.nom}, ${jourLong(i.debut)}, ${equipe} ${dePlage(i)}`, date: i.debut.slice(0, 10) });
	}
	if (contient(s, `${d.annee}-12-25T12:00`)) liste.push({ genre: 'fete', texte: 'Garde de Noël', date: `${d.annee}-12-25` });
	if (contient(s, `${d.annee}-12-31T23:00`)) liste.push({ genre: 'fete', texte: 'Garde du Nouvel An', date: `${d.annee}-12-31` });
	return liste;
}

// Les plages d'astreinte d'un jour : « 18 h – 6 h » (une nuit), « 24 h », « dès 18 h », « jusqu’à 6 h ».
export function plagesDuJour(date: string, periodes: PeriodePlanning[]): string[] {
	const debutJour = `${date}T00:00`;
	const finJour = `${lendemain(date)}T00:00`;
	const plages: string[] = [];
	for (const p of periodes) {
		if (p.fin <= debutJour || p.debut >= finJour) continue;
		const nuit = estNuit(p);
		if (p.debut >= debutJour) plages.push(nuit ? `${heure(p.debut)} – ${heure(p.fin)}` : `dès ${heure(p.debut)}`);
		else if (p.fin >= finJour) plages.push('24 h');
		else if (!nuit) plages.push(`jusqu’à ${heure(p.fin)}`);
	}
	return plages;
}

// La semaine jour par jour, du jour de relève à la veille de la suivante ; jusqu'au vendredi soir si la relève tombe un férié (Noël).
export function joursDeLaSemaine(s: SemaineCalculee, d: Donnees, mode: Mode): { date: string; plages: string[]; reperes: Repere[] }[] {
	const reperes = reperesDe(s, d, mode, true);
	const fin = finDeSemaine(s.debut);
	const jours = [];
	for (let date = s.debut; date <= s.periodes.at(-1)!.fin.slice(0, 10); date = lendemain(date)) {
		const plages = plagesDuJour(date, s.periodes);
		if (date >= fin && plages.length === 0) break;
		const feries = date >= fin ? d.feries.filter((f) => f.date === date).map((f): Repere => ({ genre: 'ferie', texte: f.nom, date })) : [];
		jours.push({ date, plages, reperes: [...feries, ...reperes.filter((r) => r.date === date)] });
	}
	return jours;
}

// Le mois en bandes : une ligne par semaine d'astreinte qui touche le mois, sept jours de la relève à la veille de la suivante.
export function grilleDuMois<S extends { debut: string }>(annee: number, mois: number, semaines: S[]): { semaine: S; jours: { date: string; dansLeMois: boolean }[] }[] {
	const prefixe = `${annee}-${String(mois).padStart(2, '0')}`;
	return semaines
		.map((semaine) => {
			const jours = [];
			for (let date = semaine.debut; date < finDeSemaine(semaine.debut); date = lendemain(date)) jours.push({ date, dansLeMois: date.startsWith(prefixe) });
			return { semaine, jours };
		})
		.filter((l) => l.jours.some((j) => j.dansLeMois));
}

// Les repères des jours de la grille du mois, chacun à son jour, sans doublon ni remplacement.
// Une case peut recevoir le repère d'une autre semaine : quand la relève tombe à Noël, la garde est dans la semaine d'avant.
export function reperesDeLaGrille(lignes: { semaine: SemaineCalculee }[], d: Donnees, mode: Mode): Repere[] {
	const vus = new Set<string>();
	const liste: Repere[] = [];
	for (const l of lignes)
		for (const r of reperesDe(l.semaine, d, mode, true)) {
			const cle = `${r.genre}${r.date}${r.texte}`;
			if (r.genre !== 'remplacement' && !vus.has(cle)) {
				vus.add(cle);
				liste.push(r);
			}
		}
	const ordre = Object.keys(SIGNES);
	return liste.sort((a, b) => a.date.localeCompare(b.date) || ordre.indexOf(a.genre) - ordre.indexOf(b.genre));
}

// « 1 astreinte, 1 manœuvre, 2 fériés » (moi) ; « 4 semaines, … » (toutes les équipes).
export function resumeDuMois(annee: number, mois: number, semaines: (SemaineCalculee & { mienne: boolean })[], d: Donnees, mode: Mode): string {
	const prefixe = `${annee}-${String(mois).padStart(2, '0')}`;
	const manoeuvres = d.manoeuvres.filter((m) => m.debut.startsWith(prefixe) && (mode === 'equipes' || m.convoque)).length;
	const feries = d.feries.filter((f) => f.date.startsWith(prefixe)).length;
	const miennes = semaines.filter((s) => s.mienne).length;
	return [mode === 'moi' ? (miennes ? pluriel(miennes, 'astreinte') : 'Aucune astreinte') : pluriel(semaines.length, 'semaine'), ...(manoeuvres ? [pluriel(manoeuvres, 'manœuvre')] : []), ...(feries ? [pluriel(feries, 'férié')] : [])].join(', ');
}
