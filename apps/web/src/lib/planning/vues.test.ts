import { describe, expect, it } from 'vitest';
import centre from '$centre';
import { calculerAnnee, feries } from '@gyro-caserne/socle';
import { grilleDuMois, joursDeLaSemaine, plagesDuJour, reperesDe, reperesDeLaGrille, resumeDuMois, type Donnees } from './vues.ts';

const semaines = calculerAnnee(2026, centre.astreinte, [1, 2, 3, 4], new Map()).map((s) => ({ ...s, mienne: s.equipeId === 1 }));
const semaine = (debut: string) => semaines.find((s) => s.debut === debut)!;
const d: Donnees = {
	annee: 2026,
	feries: feries(2026),
	vacances: [{ id: 1, nom: 'Vacances de la Toussaint', debut: '2026-10-17', fin: '2026-11-02' }],
	manoeuvres: [
		{ id: 1, debut: '2026-11-08T08:30', theme: 'Sport + SAP', convoque: true },
		{ id: 2, debut: '2026-11-10T19:00', theme: 'Feux', convoque: false }
	],
	remplacements: [{ debut: '2026-11-09T18:00', fin: '2026-11-10T06:00', titulaire: 'Alice Martin', remplacant: 'Bruno Petit', moi: null }]
};

describe('vues du planning', () => {
	it('les plages d’un jour : nuit, journée entière, début et fin d’un week-end', () => {
		const p = semaine('2026-11-06').periodes;
		expect(plagesDuJour('2026-11-06', p)).toEqual(['dès 18 h']);
		expect(plagesDuJour('2026-11-07', p)).toEqual(['24 h']);
		expect(plagesDuJour('2026-11-09', p)).toEqual(['jusqu’à 6 h', '18 h – 6 h']);
		// Le 11 novembre est férié : toute la journée.
		expect(plagesDuJour('2026-11-11', p)).toEqual(['24 h']);
		expect(plagesDuJour('2026-11-13', p)).toEqual([]);
	});

	it('la semaine du vendredi au jeudi, avec ses repères du jour', () => {
		const jours = joursDeLaSemaine(semaine('2026-11-06'), d, 'equipes');
		expect(jours.map((j) => j.date)).toEqual(['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12']);
		expect(jours[2]!.reperes).toEqual([{ genre: 'manoeuvre', texte: '« Sport + SAP », 8 h 30', date: '2026-11-08' }]);
		expect(jours[3]!.reperes[0]).toMatchObject({ genre: 'remplacement', texte: expect.stringContaining('Bruno Petit remplace Alice Martin') });
		expect(jours[5]!.reperes[0]).toMatchObject({ genre: 'ferie', texte: 'Armistice 1918' });
	});

	it('un créneau : dit par ses heures, jamais « nuit du »', () => {
		const creneau = { ...d, remplacements: [{ debut: '2026-11-09T21:00', fin: '2026-11-10T05:00', titulaire: 'Alice Martin', remplacant: 'Bruno Petit', moi: 'cede' as const, creneau: true }] };
		expect(reperesDe(semaine('2026-11-06'), creneau, 'moi').find((x) => x.genre === 'remplacement')).toEqual({ genre: 'remplacement', texte: 'Bruno Petit me remplace, du lundi 9 novembre, 21 h au mardi 10 novembre, 5 h', date: '2026-11-09' });
		// Sans la marque, la même plage se dit comme avant.
		const sans = { ...d, remplacements: [{ ...creneau.remplacements[0]!, creneau: undefined }] };
		expect(reperesDe(semaine('2026-11-06'), sans, 'moi').find((x) => x.genre === 'remplacement')!.texte).toBe('Bruno Petit me remplace, nuit du lundi 9 novembre');
	});

	it('un départ accordé sans remplaçant : « indisponible », sans le motif', () => {
		const absent = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00', titulaire: 'Alice Martin', remplacant: '', absent: true };
		expect(reperesDe(semaine('2026-11-06'), { ...d, remplacements: [{ ...absent, moi: 'cede' as const }] }, 'moi').find((x) => x.genre === 'remplacement')!.texte).toBe('je suis indisponible, nuit du lundi 9 novembre');
		expect(reperesDe(semaine('2026-11-06'), { ...d, remplacements: [{ ...absent, moi: null }] }, 'equipes').find((x) => x.genre === 'remplacement')!.texte).toBe('Alice Martin indisponible, nuit du lundi 9 novembre');
	});

	it('un remplacement court : sa seule plage, « de 20 h à 22 h »', () => {
		const court = { ...d, remplacements: [{ debut: '2026-11-09T20:00', fin: '2026-11-09T22:00', titulaire: 'Alice Martin', remplacant: 'Bruno Petit', moi: 'cede' as const }] };
		expect(reperesDe(semaine('2026-11-06'), court, 'moi').find((x) => x.genre === 'remplacement')).toEqual({ genre: 'remplacement', texte: 'Bruno Petit me remplace, lundi 9 novembre, de 20 h à 22 h', date: '2026-11-09' });
	});

	it('un court après minuit est rangé sous le jour de sa nuit, même la dernière nuit de la semaine', () => {
		const court = (debut: string, fin: string) => ({ ...d, remplacements: [{ debut, fin, titulaire: 'Alice Martin', remplacant: 'Chloé Durand', moi: 'prend' as const }] });
		const repereDu = (donnees: Donnees) => joursDeLaSemaine(semaine('2026-11-13'), donnees, 'equipes').flatMap((j) => j.reperes.filter((r) => r.genre === 'remplacement').map((r) => ({ jour: j.date, texte: r.texte })));
		// Nuit du jeudi 19 au vendredi 20, la dernière : le vendredi n'a pas de ligne.
		expect(repereDu(court('2026-11-20T00:15', '2026-11-20T02:15'))).toEqual([{ jour: '2026-11-19', texte: 'je remplace Alice Martin, vendredi 20 novembre, de 0 h 15 à 2 h 15' }]);
		// Vue Année : dans sa semaine, pas dans la suivante.
		expect(reperesDe(semaine('2026-11-13'), court('2026-11-20T00:15', '2026-11-20T02:15'), 'moi').filter((r) => r.genre === 'remplacement')).toHaveLength(1);
		expect(reperesDe(semaine('2026-11-20'), court('2026-11-20T00:15', '2026-11-20T02:15'), 'moi').filter((r) => r.genre === 'remplacement')).toEqual([]);
		// En milieu de semaine : sous le lundi, jour de la nuit, pas sous le mardi.
		expect(repereDu(court('2026-11-17T01:00', '2026-11-17T03:00'))).toEqual([{ jour: '2026-11-16', texte: 'je remplace Alice Martin, mardi 17 novembre, de 1 h à 3 h' }]);
		// À cheval sur minuit, ou jusqu'à minuit : le jour du début.
		expect(repereDu(court('2026-11-17T23:00', '2026-11-18T01:00'))).toEqual([{ jour: '2026-11-17', texte: 'je remplace Alice Martin, mardi 17 novembre, de 23 h à 1 h' }]);
		expect(repereDu(court('2026-11-18T22:00', '2026-11-19T00:00'))).toEqual([{ jour: '2026-11-18', texte: 'je remplace Alice Martin, mercredi 18 novembre, de 22 h à minuit' }]);
		// Le week-end (24 h sur 24), après minuit : le jour même.
		expect(repereDu(court('2026-11-15T01:00', '2026-11-15T03:00'))).toEqual([{ jour: '2026-11-15', texte: 'je remplace Alice Martin, dimanche 15 novembre, de 1 h à 3 h' }]);
	});

	it('une fête du centre : l’équipe imposée et ses heures, dans la semaine et sous son jour', () => {
		const s = { ...semaine('2026-12-04'), imposees: [{ debut: '2026-12-05T18:00', fin: '2026-12-06T02:00', nom: 'Sainte-Barbe', equipeId: 3 }] };
		const avecEquipes = { ...d, equipes: [{ id: 3, nom: 'Équipe 3' }] };
		expect(reperesDe(s, avecEquipes, 'moi').filter((r) => r.genre === 'fete')).toEqual([{ genre: 'fete', texte: 'Sainte-Barbe, samedi 5 décembre, Équipe 3 de 18 h à 2 h', date: '2026-12-05' }]);
		expect(joursDeLaSemaine(s, avecEquipes, 'equipes').find((j) => j.date === '2026-12-05')!.reperes).toEqual([{ genre: 'fete', texte: 'Sainte-Barbe, Équipe 3 de 18 h à 2 h', date: '2026-12-05' }]);
	});

	it('mes repères : seulement mes manœuvres et mes remplacements', () => {
		const r = reperesDe(semaine('2026-11-06'), d, 'moi');
		expect(r.map((x) => x.genre)).toEqual(['ferie', 'manoeuvre']);
	});

	it('le mois en bandes de semaines (vendredi → jeudi), à cheval sur deux mois', () => {
		const g = grilleDuMois(2026, 11, semaines);
		expect(g[0]!.semaine.debut).toBe('2026-10-30');
		expect(g[0]!.jours.map((j) => j.dansLeMois)).toEqual([false, false, true, true, true, true, true]);
		expect(g.at(-1)!.semaine.debut).toBe('2026-11-27');
		expect(g).toHaveLength(5);
	});

	it('janvier commence par la semaine de l’année d’avant : jours sans semaine', () => {
		const g = grilleDuMois(2026, 1, semaines);
		expect(g[0]!.semaine.debut).toBe('2026-01-02');
	});

	it('résume un mois', () => {
		const nov = semaines.filter((s) => s.debut.startsWith('2026-11'));
		expect(resumeDuMois(2026, 11, nov, d, 'moi')).toBe('1 astreinte, 1 manœuvre, 2 fériés');
		expect(resumeDuMois(2026, 11, nov, d, 'equipes')).toBe('4 semaines, 2 manœuvres, 2 fériés');
		expect(
			resumeDuMois(
				2026,
				2,
				semaines.filter((s) => s.debut.startsWith('2026-02')),
				{ ...d, manoeuvres: [] },
				'moi'
			)
		).toBe('1 astreinte');
	});

	it('Noël 2026 tombe un vendredi de relève : la semaine va jusqu’au vendredi 18 h, avec la garde de Noël', () => {
		const jours = joursDeLaSemaine(semaine('2026-12-18'), d, 'equipes');
		const noel = jours.find((j) => j.date === '2026-12-25')!;
		expect(noel.plages).toEqual(['jusqu’à 18 h']);
		expect(noel.reperes.map((r) => r.texte)).toEqual(['Noël', 'Garde de Noël']);
		// Une semaine ordinaire s'arrête au jeudi.
		expect(joursDeLaSemaine(semaine('2026-11-06'), d, 'equipes')).toHaveLength(7);
	});

	it('les repères de la grille du mois : chacun à son jour, sans doublon ni remplacement ; Noël et le Nouvel An marqués', () => {
		const r = reperesDeLaGrille(grilleDuMois(2026, 12, semaines), d, 'moi');
		// La garde de Noël est dans la semaine du 18, mais le 25 est la première case de celle du 25.
		expect(r.filter((x) => x.date === '2026-12-25').map((x) => `${x.genre} ${x.texte}`)).toEqual(['ferie Noël', 'fete Garde de Noël']);
		expect(r.filter((x) => x.genre === 'fete').map((x) => x.date)).toEqual(['2026-12-25', '2026-12-31']);
		expect(reperesDeLaGrille(grilleDuMois(2026, 11, semaines), d, 'equipes').map((x) => x.genre)).toEqual(['ferie', 'manoeuvre', 'manoeuvre', 'ferie']);
	});
});
