import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { enregistrerManoeuvre, planningDe, publierAnnee, reglerRoulement } from '../src/planning/annee.ts';
import { planningDuMatin } from '../src/planning/manoeuvres.ts';
import { repondreEvenement } from '../src/actions/interactions.ts';
import { enTeteDe, filDeNotifications } from '../src/notifications.ts';
import { remplacementsDuMoment } from '../src/remplacements/moment.ts';
import { remplacementsAuDepart } from '../src/remplacements/depart.ts';
import { lireContexte, mesTranches } from '../src/remplacements/contexte.ts';
import { demandeVue, remplacementsAValider, remplacementsDe } from '../src/remplacements/lectures.ts';
import { accepterDemande, annulerDemande, demanderRemplacement, refuserValidation, valider } from '../src/remplacements/demandes.ts';
import { demanderManoeuvreAuChef, manoeuvresAuChef, partirApresDemande, partirSansRemplacant, revenir } from '../src/remplacements/au-chef.ts';
import { affectationEquipe, attribution, avisRemplacement, demandeRemplacement, destinataireRemplacement, equipe, gardeArmement, manoeuvre, personne, profil, publication, reponseEvenement, responsabilite } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const reglage = centreExemple.astreinte;
// Un dimanche matin, heure fixée : rien ne dépend de l'heure du jour.
const maintenant = '2026-11-01T10:00';
// Semaine du vendredi 6 novembre : équipe 1 ; du 13 : équipe 2.
const nuitLundi9 = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' };

// Chef de centre (sans équipe) ; équipe 1 : Alice, David, Élodie (chef de garde) ; Bruno (équipe 2).
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const ids = (await base.select().from(equipe).orderBy(equipe.ordreRotation)).map((e) => e.id);
	const roles = await base.select().from(responsabilite);
	const role = (systeme: string) => roles.find((r) => r.systeme === systeme)!.id;
	const nouvelle = async (prenom: string, equipeNo: number | null) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		if (equipeNo) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId: ids[equipeNo - 1]!, debut: '2026-01-01' });
		return p!.id;
	};
	const nommer = (personneId: number, systeme: string, equipeId: number | null) =>
		base.insert(attribution).values({ personneId, responsabiliteId: role(systeme), perimetreType: equipeId === null ? 'centre' : 'equipe', perimetreId: equipeId, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const chef = await nouvelle('Chef', null);
	await nommer(chef, 'chef_centre', null);
	const alice = await nouvelle('Alice', 1);
	const david = await nouvelle('David', 1);
	const elodie = await nouvelle('Elodie', 1);
	await nommer(elodie, 'chef_equipe', ids[0]!);
	const bruno = await nouvelle('Bruno', 2);
	const qui = { type: 'super', email: 'a@b.fr' } as const;
	await reglerRoulement(base, qui, 2026, ids, maintenant);
	await publierAnnee(base, qui, 2026, maintenant);
	const a = (id: number): Acteur => ({ type: 'personne', id });
	const avisDe = async (id: number) => (await base.select().from(avisRemplacement).where(eq(avisRemplacement.personneId, id))).map((x) => x.quoi);
	const demande = async (id: number) => (await base.select().from(demandeRemplacement).where(eq(demandeRemplacement.id, id)))[0]!;
	return { base, ids, qui, chef: a(chef), alice: a(alice), david: a(david), elodie: a(elodie), bruno: a(bruno), n: { chef, alice, david, elodie, bruno }, avisDe, demande };
}

const malade = { raison: 'Malade', precision: 'Grippe' };

describe('partir sans remplaçant : la demande', () => {
	it('une ou plusieurs gardes : à trancher par le chef de garde, le chef de centre et l’adjoint, sans destinataire', async () => {
		const { base, alice, n, avisDe, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ genre: 'remplacement', auChef: 'partir', raison: 'Malade', mot: 'Grippe', etat: 'a_valider', remplacantId: null, periodes: JSON.stringify([nuitLundi9]), debut: nuitLundi9.debut, creneau: null });
		expect(await base.select().from(destinataireRemplacement)).toEqual([]);
		expect(await avisDe(n.elodie)).toEqual(['a_valider']);
		expect(await avisDe(n.chef)).toEqual(['a_valider']);
		expect(await avisDe(n.alice)).toEqual([]);
		// Les heures sont prises : ni une seconde demande, ni un remplacement dessus.
		await expect(partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Période déjà dans une demande'));
		await expect(demanderRemplacement(base, alice, { periodes: [nuitLundi9] }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Période déjà dans une demande'));
	});

	it('le motif est toujours demandé, dans la liste', async () => {
		const { base, alice } = await jeu();
		await expect(partirSansRemplacant(base, alice, { periodes: [nuitLundi9], raison: null }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Choisissez un motif'));
		await expect(partirSansRemplacant(base, alice, { periodes: [nuitLundi9], raison: 'Fatigué' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Choisissez un motif'));
		await expect(partirSansRemplacant(base, alice, { periodes: [nuitLundi9], raison: 'Autre', precision: 'x'.repeat(201) }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Mot trop long'));
	});

	it('seulement sur son astreinte avec son équipe', async () => {
		const { base, bruno } = await jeu();
		await expect(partirSansRemplacant(base, bruno, { periodes: [nuitLundi9], ...malade }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Période inconnue ou déjà commencée'));
		await expect(partirSansRemplacant(base, bruno, { creneau: { debut: '2026-11-09T20:00', fin: '2026-11-09T22:00' }, ...malade }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Le créneau doit commencer pendant votre astreinte'));
	});

	it('un créneau ou quelques heures : dits par leurs heures', async () => {
		const { base, alice, demande } = await jeu();
		const creneau = await partirSansRemplacant(base, alice, { creneau: { debut: '2026-11-09T20:10', fin: '2026-11-09T22:40' }, raison: 'Imprévu familial' }, maintenant, reglage);
		expect(await demande(creneau)).toMatchObject({ auChef: 'partir', creneau: 1, court: null, periodes: JSON.stringify([{ debut: '2026-11-09T20:10', fin: '2026-11-09T22:40' }]) });
		const court = await partirSansRemplacant(base, alice, { court: { debut: '2026-11-10T03:00', duree: 2 }, raison: 'Autre' }, '2026-11-09T19:00', reglage);
		expect(await demande(court)).toMatchObject({ auChef: 'partir', creneau: 1, court: null, periodes: JSON.stringify([{ debut: '2026-11-10T03:00', fin: '2026-11-10T05:00' }]) });
	});

	it('le chef de garde qui demande : seuls le chef de centre et l’adjoint tranchent', async () => {
		const { base, elodie, n, avisDe } = await jeu();
		const id = await partirSansRemplacant(base, elodie, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		expect(await avisDe(n.chef)).toEqual(['a_valider']);
		expect(await avisDe(n.elodie)).toEqual([]);
		await expect(valider(base, elodie, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
	});
});

describe('partir sans remplaçant : la réponse du chef', () => {
	it('accord : l’agent sort de la composition, le planning dit « absent », sans le motif ; le second chef lit « Déjà traité par »', async () => {
		const { base, alice, elodie, chef, david, n, avisDe, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await expect(valider(base, david, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
		await valider(base, elodie, id, '2026-11-01T11:00', reglage);
		expect(await demande(id)).toMatchObject({ etat: 'conclue', remplacantId: null, trancheePar: `personne:${n.elodie}` });
		expect(await avisDe(n.alice)).toEqual(['validee']);
		await expect(valider(base, chef, id, '2026-11-01T11:05', reglage)).rejects.toThrow(new DonneeInvalide('Déjà traité par Elodie Test'));
		const planning = await planningDe(base, alice, 2026, maintenant, reglage);
		expect(planning.publiee && planning.remplacements).toEqual([{ ...nuitLundi9, titulaire: 'Alice Test', remplacant: '', moi: 'cede', absent: true }]);
		expect(JSON.stringify(planning)).not.toContain('Malade');
		// La période n'est plus la sienne : elle ne se redemande pas.
		const ctx = await lireContexte(base, '2026-11-01T11:00', reglage);
		expect(mesTranches(ctx, n.alice).flatMap((s) => s.tranches).find((t) => t.debut === nuitLundi9.debut)?.prise).toBe(true);
	});

	it('accord sur une garde des 7 jours : l’armement de cette garde est recalculé', async () => {
		const { base, alice, elodie } = await jeu();
		const ctx = await lireContexte(base, maintenant, reglage);
		const premiere = mesTranches(ctx, alice.type === 'personne' ? alice.id : 0)[0]!.tranches[0]!;
		const id = await partirSansRemplacant(base, alice, { periodes: [{ debut: premiere.debut, fin: premiere.fin }], ...malade }, maintenant, reglage);
		expect(await base.select().from(gardeArmement)).toEqual([]);
		await valider(base, elodie, id, '2026-11-01T11:00', reglage);
		const gardes = await base.select().from(gardeArmement);
		expect(gardes.length).toBeGreaterThan(0);
		expect(gardes.every((g) => g.tranche === premiere.debut && g.calculeLe === '2026-11-01T11:00')).toBe(true);
	});

	it('refus : l’agent reste prévu et en est prévenu, avec le mot du chef', async () => {
		const { base, alice, elodie, n, avisDe, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await refuserValidation(base, elodie, id, 'Personne pour te remplacer', '2026-11-01T11:00', reglage);
		expect(await demande(id)).toMatchObject({ etat: 'refusee', motif: 'Personne pour te remplacer', trancheePar: `personne:${n.elodie}` });
		expect(await avisDe(n.alice)).toEqual(['refus_chef']);
		const planning = await planningDe(base, alice, 2026, maintenant, reglage);
		expect(planning.publiee && planning.remplacements).toEqual([]);
		// Refusée : ni relancée la veille, ni expirée ensuite ; les heures se redemandent.
		await remplacementsDuMoment(base, '2026-11-08T09:00');
		await remplacementsDuMoment(base, '2026-11-10T07:00');
		expect(await demande(id)).toMatchObject({ etat: 'refusee' });
		expect(await avisDe(n.alice)).toEqual(['refus_chef']);
		expect(await avisDe(n.chef)).toEqual(['a_valider']);
		await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], raison: 'Autre' }, '2026-11-01T12:00', reglage);
	});

	it('l’agent annule tant que ce n’est pas tranché ; ensuite, non', async () => {
		const { base, alice, elodie, n, avisDe, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await annulerDemande(base, alice, id, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ etat: 'annulee', trancheePar: `personne:${n.alice}` });
		const autre = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await valider(base, elodie, autre, maintenant, reglage);
		await expect(annulerDemande(base, alice, autre, maintenant, reglage)).rejects.toThrow(DonneeInvalide);
		await expect(annulerDemande(base, elodie, autre, maintenant, reglage)).rejects.toThrow(DonneeInvalide);
		// Annulée : les chefs le savent.
		expect(await avisDe(n.elodie)).toEqual(['a_valider', 'annulee', 'a_valider']);
	});

	it('sans réponse au début, elle reste ouverte jusqu’à la fin ; un accord en cours vaut à partir de ce moment', async () => {
		const { base, alice, elodie, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await remplacementsDuMoment(base, '2026-11-09T19:00');
		expect((await demande(id)).etat).toBe('a_valider');
		await valider(base, elodie, id, '2026-11-09T21:07', reglage);
		// Coupée : dite par ses heures, comme un créneau.
		expect(await demande(id)).toMatchObject({ etat: 'conclue', creneau: 1, debut: '2026-11-09T21:07', periodes: JSON.stringify([{ debut: '2026-11-09T21:07', fin: nuitLundi9.fin }]) });
	});

	it('un départ sur plusieurs semaines reste lu après huit jours : l’agent reste hors de ses gardes', async () => {
		const { base, alice, elodie, n } = await jeu();
		const ctx = await lireContexte(base, maintenant, reglage);
		const toutes = mesTranches(ctx, n.alice).flatMap((s) => s.tranches);
		const loin = toutes.find((t) => t.debut > '2026-11-20')!;
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9, { debut: loin.debut, fin: loin.fin }], ...malade }, maintenant, reglage);
		await valider(base, elodie, id, maintenant, reglage);
		const plusTard = await lireContexte(base, '2026-11-19T10:00', reglage);
		expect(mesTranches(plusTard, n.alice).flatMap((s) => s.tranches).find((t) => t.debut === loin.debut)?.prise).toBe(true);
	});

	it('au départ de l’agent du centre, sa demande au chef en cours est close', async () => {
		const { base, alice, elodie, n, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await base.batch((await remplacementsAuDepart(base, n.alice, '2026-11-09T20:00')) as never);
		expect(await demande(id)).toMatchObject({ etat: 'annulee' });
		expect((await remplacementsAValider(base, elodie, '2026-11-09T20:00')).length).toBe(0);
	});

	it('sans réponse à la fin : expirée, l’agent est prévenu', async () => {
		const { base, alice, n, avisDe, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await remplacementsDuMoment(base, '2026-11-10T05:50');
		expect((await demande(id)).etat).toBe('a_valider');
		await remplacementsDuMoment(base, '2026-11-10T06:00');
		expect((await demande(id)).etat).toBe('expiree');
		expect(await avisDe(n.alice)).toEqual(['expiree']);
	});

	it('à traiter : compté pour les chefs qui tranchent, en SQL comme dans la liste, jusqu’à la fin de la période', async () => {
		const { base, alice, elodie, chef, david } = await jeu();
		await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		for (const [qui, n] of [[elodie, 1], [chef, 1], [david, 0], [alice, 0]] as const) {
			expect((await enTeteDe(base, qui, '2026-11-01', maintenant)).remplacementsAValider).toBe(n);
			expect((await remplacementsAValider(base, qui, maintenant)).length).toBe(n);
			expect((await remplacementsDe(base, qui, maintenant, reglage)).aValider.length).toBe(n);
		}
		// Commencée, toujours à traiter.
		expect((await enTeteDe(base, elodie, '2026-11-09', '2026-11-09T22:00')).remplacementsAValider).toBe(1);
		expect((await remplacementsAValider(base, elodie, '2026-11-09T22:00')).map((x) => x.texte)).toEqual(['Partir sans remplaçant, Alice Test, nuit du lundi 9 novembre']);
		const fil = await filDeNotifications(base, elodie, maintenant);
		expect(fil.lignes.filter((l) => l.type === 'remplacement').map((l) => 'titre' in l && l.titre)).toEqual(['Demande au chef']);
	});

	it('le motif ne se voit que de l’agent et des chefs qui tranchent', async () => {
		const { base, alice, elodie, bruno, david } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		const vueChef = await demandeVue(base, elodie, id, maintenant, reglage);
		expect('demande' in vueChef && vueChef.demande).toMatchObject({ auChef: 'partir', raison: 'Malade', mot: 'Grippe', moi: 'valideur', gestes: { valider: true, annuler: false } });
		const vueAgent = await demandeVue(base, alice, id, maintenant, reglage);
		expect('demande' in vueAgent && vueAgent.demande).toMatchObject({ raison: 'Malade', moi: 'demandeur', gestes: { valider: false, annuler: true } });
		await expect(demandeVue(base, bruno, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
		await expect(demandeVue(base, david, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
	});
});

describe('partir depuis une demande de remplacement restée sans preneur', () => {
	it('la demande de remplacement est close, la demande au chef reprend ses périodes', async () => {
		const { base, alice, bruno, n, avisDe, demande } = await jeu();
		const ouverte = await demanderRemplacement(base, alice, { periodes: [nuitLundi9] }, maintenant, reglage);
		await expect(partirApresDemande(base, bruno, ouverte, malade, maintenant, reglage)).rejects.toThrow(RefusDroit);
		await expect(partirApresDemande(base, alice, ouverte, { raison: null }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Choisissez un motif'));
		const vue = await demandeVue(base, alice, ouverte, maintenant, reglage);
		expect('demande' in vue && vue.demande?.gestes.partir).toBe(true);
		const id = await partirApresDemande(base, alice, ouverte, malade, maintenant, reglage);
		expect(await demande(ouverte)).toMatchObject({ etat: 'annulee', motif: null, trancheePar: `personne:${n.alice}` });
		expect(await demande(id)).toMatchObject({ auChef: 'partir', etat: 'a_valider', periodes: JSON.stringify([nuitLundi9]), raison: 'Malade' });
		expect(await avisDe(n.elodie)).toEqual(['a_valider']);
		await expect(partirApresDemande(base, alice, ouverte, malade, maintenant, reglage)).rejects.toThrow(DonneeInvalide);
	});

	it('pas une demande déjà prise par un collègue', async () => {
		const { base, alice, bruno } = await jeu();
		const ouverte = await demanderRemplacement(base, alice, { periodes: [nuitLundi9] }, maintenant, reglage);
		await accepterDemande(base, bruno, ouverte, maintenant, reglage);
		await expect(partirApresDemande(base, alice, ouverte, malade, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Cette demande n’est plus sans preneur'));
	});
});

describe('je reviens finalement', () => {
	it('avant le début : l’agent redevient prévu, sans demander ; les chefs sont prévenus ; le planning ne dit plus « indisponible »', async () => {
		const { base, alice, elodie, bruno, n, avisDe, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		// Pas encore accordé : rien à revenir, l'agent annule.
		await expect(revenir(base, alice, id, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Rien à revenir sur cette demande'));
		await valider(base, elodie, id, maintenant, reglage);
		await expect(revenir(base, bruno, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
		await revenir(base, alice, id, '2026-11-02T10:00', reglage);
		expect(await demande(id)).toMatchObject({ etat: 'annulee', motif: 'Revenu finalement', trancheePar: `personne:${n.alice}` });
		expect(await avisDe(n.elodie)).toEqual(['a_valider', 'informe']);
		expect(await avisDe(n.chef)).toEqual(['a_valider', 'informe']);
		const planning = await planningDe(base, alice, 2026, '2026-11-02T10:00', reglage);
		expect(planning.publiee && planning.remplacements).toEqual([]);
		const ctx = await lireContexte(base, '2026-11-02T10:00', reglage);
		expect(mesTranches(ctx, n.alice).flatMap((s) => s.tranches).find((t) => t.debut === nuitLundi9.debut)?.prise).toBe(false);
		await expect(revenir(base, alice, id, '2026-11-02T10:05', reglage)).rejects.toThrow(DonneeInvalide);
	});

	it('pendant la garde : de retour à partir de maintenant, le passé reste indisponible ; après la fin, trop tard', async () => {
		const { base, alice, elodie, demande } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		await valider(base, elodie, id, maintenant, reglage);
		await revenir(base, alice, id, '2026-11-09T23:30', reglage);
		expect(await demande(id)).toMatchObject({ etat: 'conclue', creneau: 1, motif: 'Revenu finalement', periodes: JSON.stringify([{ debut: nuitLundi9.debut, fin: '2026-11-09T23:30' }]) });
		const autre = await partirSansRemplacant(base, alice, { periodes: [{ debut: '2026-11-10T18:00', fin: '2026-11-11T06:00' }], ...malade }, maintenant, reglage);
		await valider(base, elodie, autre, maintenant, reglage);
		await expect(revenir(base, alice, autre, '2026-11-11T06:00', reglage)).rejects.toThrow(new DonneeInvalide('Période déjà finie'));
	});

	it('sur une garde des 7 jours : l’armement des gardes rendues est recalculé', async () => {
		const { base, alice, elodie, n } = await jeu();
		const ctx = await lireContexte(base, maintenant, reglage);
		const premiere = mesTranches(ctx, n.alice)[0]!.tranches[0]!;
		const id = await partirSansRemplacant(base, alice, { periodes: [{ debut: premiere.debut, fin: premiere.fin }], ...malade }, maintenant, reglage);
		await valider(base, elodie, id, '2026-11-01T11:00', reglage);
		await revenir(base, alice, id, '2026-11-01T12:00', reglage);
		const gardes = await base.select().from(gardeArmement);
		expect(gardes.length).toBeGreaterThan(0);
		expect(gardes.every((g) => g.calculeLe === '2026-11-01T12:00')).toBe(true);
	});

	it('la vue propose « Je reviens finalement » au seul agent, sur un départ accordé pas fini', async () => {
		const { base, alice, elodie } = await jeu();
		const id = await partirSansRemplacant(base, alice, { periodes: [nuitLundi9], ...malade }, maintenant, reglage);
		const avant = await demandeVue(base, alice, id, maintenant, reglage);
		expect('demande' in avant && avant.demande?.gestes.revenir).toBe(false);
		await valider(base, elodie, id, maintenant, reglage);
		const agent = await demandeVue(base, alice, id, maintenant, reglage);
		expect('demande' in agent && agent.demande?.gestes.revenir).toBe(true);
		const chef = await demandeVue(base, elodie, id, maintenant, reglage);
		expect('demande' in chef && chef.demande?.gestes.revenir).toBe(false);
	});
});

describe('quitter ou rejoindre une manœuvre', () => {
	async function avecManoeuvres() {
		const j = await jeu();
		const m1 = await enregistrerManoeuvre(j.base, j.qui, { debut: '2026-11-08T08:30', theme: 'Secourisme', lieu: 'Caserne', convoques: [j.ids[0]!], petitDejeuner: false }, maintenant);
		const m2 = await enregistrerManoeuvre(j.base, j.qui, { debut: '2026-11-15T08:30', theme: 'Incendie', lieu: 'Caserne', convoques: [j.ids[1]!], petitDejeuner: false }, maintenant);
		const tous = await enregistrerManoeuvre(j.base, j.qui, { debut: '2026-11-22T08:30', theme: 'Sainte Barbe', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, maintenant);
		// Annoncées sur « Le centre » (deux semaines avant) : la réponse de chacun y est notée.
		await planningDuMatin(j.base, '2026-11-01T08:00');
		await planningDuMatin(j.base, '2026-11-09T08:00');
		const lue = async (id: number) => (await j.base.select().from(manoeuvre).where(eq(manoeuvre.id, id)))[0]!;
		return { ...j, m1, m2, tous, lue };
	}

	it('quitter : motif, accord du chef de l’équipe convoquée ; l’agent n’est plus convoqué, sa réponse s’efface', async () => {
		const { base, ids, alice, elodie, chef, bruno, n, m1, lue, avisDe, demande } = await avecManoeuvres();
		const pub = (await lue(m1)).publicationId!;
		await repondreEvenement(base, alice, pub, 'present', maintenant);
		await expect(demanderManoeuvreAuChef(base, alice, { manoeuvreId: m1, sens: 'quitter', raison: null }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Choisissez un motif'));
		await expect(demanderManoeuvreAuChef(base, bruno, { manoeuvreId: m1, sens: 'quitter', ...malade }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous n’êtes pas convoqué à cette manœuvre'));
		const id = await demanderManoeuvreAuChef(base, alice, { manoeuvreId: m1, sens: 'quitter', ...malade }, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ genre: 'manoeuvre', auChef: 'quitter', manoeuvreId: m1, manoeuvreCibleId: null, etat: 'a_valider', raison: 'Malade' });
		await expect(demanderManoeuvreAuChef(base, alice, { manoeuvreId: m1, sens: 'quitter', ...malade }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Demande déjà envoyée pour cette manœuvre'));
		expect(await avisDe(n.elodie)).toEqual(['a_valider']);
		await valider(base, elodie, id, maintenant, reglage);
		await expect(refuserValidation(base, chef, id, null, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Déjà traité par Elodie Test'));
		expect(JSON.parse((await lue(m1)).convoques)).toEqual({ equipes: [ids[0]], ajoutes: [], retires: [n.alice] });
		const [p] = await base.select().from(publication).where(eq(publication.id, pub));
		expect(JSON.parse(p!.convoques!)).toMatchObject({ retires: [n.alice] });
		expect(await base.select().from(reponseEvenement).where(eq(reponseEvenement.personneId, n.alice))).toEqual([]);
		expect(await avisDe(n.alice)).toEqual(['validee']);
		const planning = await planningDe(base, alice, 2026, maintenant, reglage);
		expect(planning.publiee && planning.manoeuvres.find((m) => m.id === m1)?.convoque).toBe(false);
	});

	it('rejoindre : sans motif, accord ; l’agent est convoqué et noté présent ; refusé : rien ne change', async () => {
		const { base, alice, bruno, chef, n, m1, m2, tous, lue, demande } = await avecManoeuvres();
		await expect(demanderManoeuvreAuChef(base, alice, { manoeuvreId: m1, sens: 'rejoindre' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous êtes déjà convoqué à cette manœuvre'));
		await expect(demanderManoeuvreAuChef(base, alice, { manoeuvreId: tous, sens: 'rejoindre' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous êtes déjà convoqué à cette manœuvre'));
		const id = await demanderManoeuvreAuChef(base, alice, { manoeuvreId: m2, sens: 'rejoindre', raison: 'Malade' }, maintenant, reglage);
		expect(await demande(id)).toMatchObject({ auChef: 'rejoindre', raison: null, etat: 'a_valider' });
		await valider(base, chef, id, maintenant, reglage);
		expect(JSON.parse((await lue(m2)).convoques)).toMatchObject({ ajoutes: [n.alice], retires: [] });
		const pub = (await lue(m2)).publicationId!;
		expect(await base.select().from(reponseEvenement).where(eq(reponseEvenement.personneId, n.alice))).toEqual([{ publicationId: pub, personneId: n.alice, reponse: 'present' }]);
		const planning = await planningDe(base, alice, 2026, maintenant, reglage);
		expect(planning.publiee && planning.manoeuvres.find((m) => m.id === m2)?.convoque).toBe(true);
		// Refusée : Bruno reste hors de la manœuvre de l'équipe 1.
		const autre = await demanderManoeuvreAuChef(base, bruno, { manoeuvreId: m1, sens: 'rejoindre' }, maintenant, reglage);
		await refuserValidation(base, chef, autre, null, maintenant, reglage);
		expect(JSON.parse((await lue(m1)).convoques)).not.toMatchObject({ ajoutes: [n.bruno] });
	});

	it('manœuvre de tout le centre : seuls le chef de centre et l’adjoint tranchent ; quitter la note absent', async () => {
		const { base, alice, elodie, chef, n, tous, avisDe } = await avecManoeuvres();
		const id = await demanderManoeuvreAuChef(base, alice, { manoeuvreId: tous, sens: 'quitter', raison: 'Imprévu professionnel' }, maintenant, reglage);
		expect(await avisDe(n.elodie)).toEqual([]);
		await expect(valider(base, elodie, id, maintenant, reglage)).rejects.toThrow(RefusDroit);
		await valider(base, chef, id, maintenant, reglage);
		const pub = (await base.select().from(manoeuvre).where(eq(manoeuvre.id, tous)))[0]!.publicationId!;
		expect(await base.select().from(reponseEvenement).where(eq(reponseEvenement.personneId, n.alice))).toEqual([{ publicationId: pub, personneId: n.alice, reponse: 'absent' }]);
		// Notée absente : elle ne redemande pas.
		await expect(demanderManoeuvreAuChef(base, alice, { manoeuvreId: tous, sens: 'quitter', raison: 'Autre' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous êtes déjà noté absent à cette manœuvre'));
	});

	it('tout le centre, pas encore annoncée : on ne la quitte pas encore', async () => {
		const { base, alice, qui } = await jeu();
		const loin = await enregistrerManoeuvre(base, qui, { debut: '2026-12-20T08:30', theme: 'Exercice', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, maintenant);
		await expect(demanderManoeuvreAuChef(base, alice, { manoeuvreId: loin, sens: 'quitter', raison: 'Autre' }, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Cette manœuvre n’est pas encore annoncée. Revenez quand elle le sera'));
	});

	it('la page : mes manœuvres à quitter, les autres à rejoindre (pas celles de tout le centre), et les demandes en cours', async () => {
		const { base, alice, m1, m2, tous } = await avecManoeuvres();
		await demanderManoeuvreAuChef(base, alice, { manoeuvreId: m2, sens: 'rejoindre' }, maintenant, reglage);
		const vue = await manoeuvresAuChef(base, alice, maintenant, reglage);
		expect(vue.miennes.map((m) => m.id)).toEqual([m1, tous]);
		expect(vue.autres.map((m) => [m.id, m.demandee])).toEqual([[m2, true]]);
	});
});

describe('je reviens finalement à une manœuvre', () => {
	async function avecManoeuvres() {
		const j = await jeu();
		const m1 = await enregistrerManoeuvre(j.base, j.qui, { debut: '2026-11-08T08:30', theme: 'Secourisme', lieu: 'Caserne', convoques: [j.ids[0]!], petitDejeuner: false }, maintenant);
		const tous = await enregistrerManoeuvre(j.base, j.qui, { debut: '2026-11-22T08:30', theme: 'Sainte Barbe', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, maintenant);
		await planningDuMatin(j.base, '2026-11-01T08:00');
		await planningDuMatin(j.base, '2026-11-09T08:00');
		const lue = async (id: number) => (await j.base.select().from(manoeuvre).where(eq(manoeuvre.id, id)))[0]!;
		return { ...j, m1, tous, lue };
	}

	it('quittée avec accord : de nouveau convoqué, les chefs prévenus ; une fois commencée, trop tard', async () => {
		const { base, ids, alice, elodie, n, m1, lue, avisDe, demande } = await avecManoeuvres();
		const id = await demanderManoeuvreAuChef(base, alice, { manoeuvreId: m1, sens: 'quitter', ...malade }, maintenant, reglage);
		await valider(base, elodie, id, maintenant, reglage);
		await expect(revenir(base, alice, id, '2026-11-08T08:30', reglage)).rejects.toThrow(new DonneeInvalide('Manœuvre déjà commencée'));
		await revenir(base, alice, id, '2026-11-02T10:00', reglage);
		expect(JSON.parse((await lue(m1)).convoques)).toEqual({ equipes: [ids[0]], ajoutes: [], retires: [] });
		expect(await demande(id)).toMatchObject({ etat: 'annulee', motif: 'Revenu finalement' });
		expect(await avisDe(n.elodie)).toEqual(['a_valider', 'informe']);
		const planning = await planningDe(base, alice, 2026, '2026-11-02T10:00', reglage);
		expect(planning.publiee && planning.manoeuvres.find((m) => m.id === m1)?.convoque).toBe(true);
	});

	it('tout le centre : la réponse « absent » s’efface', async () => {
		const { base, alice, chef, n, tous } = await avecManoeuvres();
		const id = await demanderManoeuvreAuChef(base, alice, { manoeuvreId: tous, sens: 'quitter', raison: 'Autre' }, maintenant, reglage);
		await valider(base, chef, id, maintenant, reglage);
		await revenir(base, alice, id, '2026-11-10T10:00', reglage);
		expect(await base.select().from(reponseEvenement).where(eq(reponseEvenement.personneId, n.alice))).toEqual([]);
	});
});
