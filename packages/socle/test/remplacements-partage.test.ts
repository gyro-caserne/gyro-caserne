import { and, eq, isNotNull } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { DonneeInvalide } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { planningDe, publierAnnee, reglerRoulement } from '../src/planning/annee.ts';
import { changerStatut } from '../src/actions/personnes.ts';
import { remplacementsDuMoment } from '../src/remplacements/moment.ts';
import { libresSur, lireContexte, mesTranches } from '../src/remplacements/contexte.ts';
import { recoller } from '../src/remplacements/tranches.ts';
import { prendrePartie } from '../src/remplacements/partage.ts';
import { demandeVue, remplacementsDe } from '../src/remplacements/lectures.ts';
import { accepterDemande, annulerDemande, demanderCreneau, demanderRemplacement, demanderRemplacementCourt, desister, refuserValidation } from '../src/remplacements/demandes.ts';
import { abonnementPush, affectationEquipe, aptitude, aptitudeAgent, attribution, avisRemplacement, demandeRemplacement, destinataireRemplacement, envoiPush, equipe, gardeArmement, personne, profil, responsabilite } from '../src/schema.ts';
import { filDeNotifications } from '../src/notifications.ts';
import { enregistrerFete } from '../src/planning/fetes.ts';
import { baseDeTest } from './base-de-test.ts';

const reglage = centreExemple.astreinte;
const maintenant = '2026-11-01T10:00';
// Semaine du vendredi 6 novembre : équipe 1 (Alice, David, Élodie), les nuits de 18 h à 6 h.
const nuitLundi9 = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' };
const nuitMardi10 = { debut: '2026-11-10T18:00', fin: '2026-11-11T06:00' };
const p = (debut: string, fin: string) => ({ debut: `2026-11-${debut}`, fin: `2026-11-${fin}` });

// Chef de centre (sans équipe) ; équipe 1 : Alice (CA1), David, Élodie (chef de garde) ; Bruno (équipe 2) ; Chloé (équipe 3, CA1).
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const ids = (await base.select().from(equipe).orderBy(equipe.ordreRotation)).map((e) => e.id);
	const roles = await base.select().from(responsabilite);
	const role = (systeme: string) => roles.find((r) => r.systeme === systeme)!.id;
	const nouvelle = async (prenom: string, equipeNo: number | null) => {
		const [x] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		if (equipeNo) await base.insert(affectationEquipe).values({ personneId: x!.id, equipeId: ids[equipeNo - 1]!, debut: '2026-01-01' });
		await base.insert(abonnementPush).values({ personneId: x!.id, endpoint: `https://fcm.googleapis.com/${prenom}`, p256dh: 'a', auth: 'b', creeLe: maintenant });
		return x!.id;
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
	const chloe = await nouvelle('Chloe', 3);
	const [ca1] = await base.select().from(aptitude).where(eq(aptitude.nom, 'CA1'));
	for (const x of [alice, chloe]) await base.insert(aptitudeAgent).values({ personneId: x, aptitudeId: ca1!.id, obtenueLe: '2020-01-01' });
	const qui = { type: 'super', email: 'a@b.fr' } as const;
	await reglerRoulement(base, qui, 2026, ids, maintenant);
	await publierAnnee(base, qui, 2026, maintenant);
	const a = (id: number): Acteur => ({ type: 'personne', id });
	const textesDe = async (id: number) =>
		(await base.select({ donnees: envoiPush.donnees }).from(envoiPush).innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId)).where(eq(abonnementPush.personneId, id))).map((e) => (JSON.parse(e.donnees) as { texte: string }).texte);
	const avisDe = async (id: number) => (await base.select().from(avisRemplacement).where(eq(avisRemplacement.personneId, id))).map((x) => x.quoi);
	const demande = async (id: number) => (await base.select().from(demandeRemplacement).where(eq(demandeRemplacement.id, id)))[0]!;
	const parties = async (id: number) => base.select().from(demandeRemplacement).where(eq(demandeRemplacement.origineId, id)).orderBy(demandeRemplacement.id);
	const destinataires = async (id: number) => (await base.select().from(destinataireRemplacement).where(eq(destinataireRemplacement.demandeId, id))).map((x) => x.personneId).sort();
	const ouverte = () => demanderRemplacement(base, a(alice), { periodes: [nuitLundi9], cibleId: null }, maintenant, reglage);
	return { base, chef: a(chef), alice: a(alice), david: a(david), elodie: a(elodie), bruno: a(bruno), chloe: a(chloe), n: { chef, alice, david, elodie, bruno, chloe }, textesDe, avisDe, demande, parties, destinataires, ouverte };
}

const mesTranchesDe = async (base: Awaited<ReturnType<typeof baseDeTest>>, qui: Acteur) => mesTranches(await lireContexte(base, maintenant, reglage), (qui as { id: number }).id).flatMap((x) => x.tranches);

describe('calculs', () => {
	it('recoller : une partie rendue rejoint le reste, sans passer d’une période demandée à l’autre', () => {
		expect(recoller([p('09T18:00', '09T22:00'), p('10T02:00', '10T06:00')], [p('09T22:00', '10T02:00')], [nuitLundi9])).toEqual([nuitLundi9]);
		expect(recoller([p('10T02:00', '10T06:00')], [p('09T22:00', '10T00:00')], [nuitLundi9])).toEqual([p('09T22:00', '10T00:00'), p('10T02:00', '10T06:00')]);
		// Deux périodes qui se touchent restent deux morceaux.
		const samedi = p('07T06:00', '08T06:00');
		const dimanche = p('08T06:00', '09T06:00');
		expect(recoller([samedi], [dimanche], [samedi, dimanche])).toEqual([samedi, dimanche]);
	});

	it('libresSur : les heures où un collègue est libre, hors de ses engagements', async () => {
		const { base, david, chloe, n } = await jeu();
		const id = await demanderCreneau(base, david, { debut: '2026-11-09T20:00', fin: '2026-11-09T22:00', cibleId: null }, maintenant, reglage);
		await accepterDemande(base, chloe, id, maintenant, reglage);
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(libresSur(ctx, n.chloe, [nuitLundi9])).toEqual([p('09T18:00', '09T20:00'), p('09T22:00', '10T06:00')]);
		expect(libresSur(ctx, n.bruno, [nuitLundi9])).toEqual([nuitLundi9]);
		// D'astreinte : rien.
		expect(libresSur(ctx, n.david, [nuitLundi9])).toEqual([]);
	});
});

describe('prendre une partie', () => {
	it('conclue : la partie devient sa demande, la demande d’origine garde le reste, les autres sont prévenus', async () => {
		const { base, alice, chloe, n, demande, parties, textesDe, avisDe } = await jeu();
		const origine = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId: null }, maintenant, reglage);
		expect(await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage)).toBe('conclue');
		expect(await demande(origine)).toMatchObject({ etat: 'attente', remplacantId: null, periodes: JSON.stringify([p('09T18:00', '09T22:00'), p('10T02:00', '10T06:00')]), periodesDemandees: JSON.stringify([nuitLundi9]), debut: '2026-11-09T18:00' });
		const [partie] = await parties(origine);
		expect(partie).toMatchObject({ genre: 'remplacement', creneau: 1, demandeurId: n.alice, remplacantId: n.chloe, etat: 'conclue', periodes: JSON.stringify([p('09T22:00', '10T02:00')]), debut: '2026-11-09T22:00', origineId: origine, manque: null });
		expect(await textesDe(n.alice)).toEqual(['Chloe Test, du lundi 9 novembre, 22 h au mardi 10 novembre, 2 h']);
		expect(await avisDe(n.elodie)).toEqual(['informe']);
		// Bruno et le chef, libres sur tout le reste, l'apprennent ; Chloé, non.
		expect((await textesDe(n.bruno)).at(-1)).toBe('Alice Test, reste à pourvoir lundi 9 novembre, de 18 h à 22 h et mardi 10 novembre, de 2 h à 6 h');
		expect((await textesDe(n.chloe)).filter((t) => t.includes('reste à pourvoir'))).toEqual([]);
		// Le planning : Chloé sur sa seule partie.
		const plan = await planningDe(base, alice, 2026, maintenant, reglage);
		expect(plan.publiee ? plan.remplacements : []).toEqual([{ ...p('09T22:00', '10T02:00'), titulaire: 'Alice Test', remplacant: 'Chloe Test', moi: 'cede', creneau: true }]);
	});

	it('à valider : une aptitude contrôlée manque, sur la seule partie', async () => {
		const { base, bruno, n, ouverte, parties, avisDe } = await jeu();
		const origine = await ouverte();
		expect(await prendrePartie(base, bruno, origine, p('09T18:00', '09T23:00'), maintenant, reglage)).toBe('a_valider');
		expect((await parties(origine))[0]).toMatchObject({ etat: 'a_valider', remplacantId: n.bruno, manque: '["CA1"]' });
		expect(await avisDe(n.elodie)).toEqual(['a_valider']);
	});

	it('refusée en clair : hors du reste, déjà commencée, sur deux périodes, pas adressée, court', async () => {
		const { base, alice, bruno, chloe, david, ouverte } = await jeu();
		const origine = await ouverte();
		const refus = (qui: Acteur, partie: { debut: string; fin: string }, message: string, quand = maintenant, id = origine) => expect(prendrePartie(base, qui, id, partie, quand, reglage)).rejects.toThrow(new DonneeInvalide(message));
		await refus(bruno, { debut: 'lundi', fin: '2026-11-09T20:00' }, 'Indiquez le début et la fin');
		await refus(bruno, p('09T22:00', '09T21:00'), 'La fin doit venir après le début');
		await refus(bruno, p('09T17:00', '09T20:00'), 'Choisissez des heures encore à pourvoir, dans une seule période');
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage);
		await refus(bruno, p('09T21:00', '09T23:00'), 'Choisissez des heures encore à pourvoir, dans une seule période');
		await refus(bruno, p('09T18:30', '09T20:00'), 'Période déjà commencée', '2026-11-09T18:10');
		await expect(prendrePartie(base, david, origine, p('09T18:00', '09T20:00'), maintenant, reglage)).rejects.toThrow('Cette demande ne vous est pas adressée');
		// Deux tranches qui se suivent : la nuit du mardi et la garde du 11 Novembre.
		const suivante = (await mesTranchesDe(base, alice)).find((t) => t.debut === nuitMardi10.fin)!;
		const deux = await demanderRemplacement(base, alice, { periodes: [nuitMardi10, suivante], cibleId: null }, maintenant, reglage);
		await refus(bruno, p('11T04:00', '11T08:00'), 'Choisissez des heures encore à pourvoir, dans une seule période', maintenant, deux);
		const court = await demanderRemplacementCourt(base, alice, { debut: '2026-11-12T20:00', duree: 2 }, '2026-11-12T18:30', reglage);
		await refus(bruno, p('12T20:00', '12T21:00'), 'Cette demande ne se partage pas', '2026-11-12T18:30', court);
	});

	it('sans durée minimale ; la partie égale à toute la demande, c’est le geste « Tout »', async () => {
		const { base, alice, bruno, chef, ouverte, parties, demande, n } = await jeu();
		const origine = await ouverte();
		expect(await prendrePartie(base, bruno, origine, p('09T18:00', '09T18:01'), maintenant, reglage)).toBe('a_valider');
		const toute = await demanderRemplacement(base, alice, { periodes: [nuitMardi10], cibleId: null }, maintenant, reglage);
		expect(await prendrePartie(base, chef, toute, nuitMardi10, maintenant, reglage)).toBe('a_valider');
		expect(await parties(toute)).toEqual([]);
		expect(await demande(toute)).toMatchObject({ etat: 'a_valider', remplacantId: n.chef, periodesDemandees: null });
	});

	it('« Tout » après une partie : tout le reste, en partie ; la demande d’origine est entièrement pourvue', async () => {
		const { base, bruno, chef, chloe, n, ouverte, parties, demande } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage);
		expect(await accepterDemande(base, chef, origine, maintenant, reglage)).toBe('a_valider');
		expect(await demande(origine)).toMatchObject({ etat: 'conclue', remplacantId: null, periodes: '[]' });
		expect((await parties(origine)).map((x) => [x.remplacantId, x.periodes])).toEqual([
			[n.chloe, JSON.stringify([p('09T22:00', '10T02:00')])],
			[n.chef, JSON.stringify([p('09T18:00', '09T22:00'), p('10T02:00', '10T06:00')])]
		]);
		// Plus rien à prendre.
		await expect(prendrePartie(base, bruno, origine, p('09T18:00', '09T19:00'), maintenant, reglage)).rejects.toThrow('Cette demande n’est plus ouverte');
	});

	it('ciblée : le collègue visé prend une partie, le reste s’ouvre à tous', async () => {
		const { base, alice, bruno, n, demande, destinataires } = await jeu();
		const origine = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId: n.bruno }, maintenant, reglage);
		await prendrePartie(base, bruno, origine, p('09T18:00', '09T22:00'), maintenant, reglage);
		expect(await demande(origine)).toMatchObject({ etat: 'attente', cibleId: null, periodes: JSON.stringify([p('09T22:00', '10T06:00')]) });
		expect(await destinataires(origine)).toEqual([n.chef, n.bruno, n.chloe].sort());
	});

	it('deux prises à la même minute : jamais deux personnes sur la même minute', async () => {
		const { base, bruno, chef, chloe, ouverte, parties } = await jeu();
		// La même partie.
		const une = await ouverte();
		const memes = await Promise.allSettled([prendrePartie(base, bruno, une, p('09T20:00', '09T22:00'), maintenant, reglage), prendrePartie(base, chef, une, p('09T20:00', '09T22:00'), maintenant, reglage)]);
		expect(memes.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect((memes.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toEqual(new DonneeInvalide('Ces heures viennent d’être prises. Choisissez de nouveau'));
		expect(await parties(une)).toHaveLength(1);
		// Des parties qui se chevauchent, puis « Tout » en même temps qu'une partie.
		const chevauchent = await Promise.allSettled([prendrePartie(base, bruno, une, p('09T22:00', '10T01:00'), maintenant, reglage), prendrePartie(base, chloe, une, p('09T23:00', '10T03:00'), maintenant, reglage), accepterDemande(base, chef, une, maintenant, reglage)]);
		expect(chevauchent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const prises = (await parties(une)).flatMap((x) => JSON.parse(x.periodes) as { debut: string; fin: string }[]).sort((x, y) => x.debut.localeCompare(y.debut));
		for (let i = 1; i < prises.length; i++) expect(prises[i]!.debut >= prises[i - 1]!.fin).toBe(true);
	});

	it('ne coûte pas plus de requêtes que « Tout »', async () => {
		const { base, alice, bruno, chef, ouverte } = await jeu();
		const une = await ouverte();
		const autre = await demanderRemplacement(base, alice, { periodes: [nuitMardi10], cibleId: null }, maintenant, reglage);
		let avant = base.requetes;
		await accepterDemande(base, chef, autre, maintenant, reglage);
		const tout = base.requetes - avant;
		avant = base.requetes;
		await prendrePartie(base, bruno, une, p('09T20:00', '09T22:00'), maintenant, reglage);
		expect(base.requetes - avant).toBeLessThanOrEqual(tout);
	});
});

describe('destinataires partiels', () => {
	it('à l’envoi, ceux libres sur une partie la reçoivent, avec la partie qu’ils peuvent prendre ; ils ne prennent pas « Tout »', async () => {
		const { base, alice, david, chloe, n, destinataires, textesDe } = await jeu();
		const creneau = await demanderCreneau(base, david, { debut: '2026-11-09T20:00', fin: '2026-11-09T22:00', cibleId: null }, maintenant, reglage);
		await accepterDemande(base, chloe, creneau, maintenant, reglage);
		const id = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId: null }, maintenant, reglage);
		expect(await destinataires(id)).toEqual([n.chef, n.bruno, n.chloe].sort());
		expect((await textesDe(n.chloe)).at(-1)).toBe('Alice Test, nuit du lundi 9 novembre, vous êtes libre lundi 9 novembre, de 18 h à 20 h et du lundi 9 novembre, 22 h au mardi 10 novembre, 6 h');
		await expect(accepterDemande(base, chloe, id, maintenant, reglage)).rejects.toThrow('Vous n’êtes pas disponible sur ces périodes');
		await expect(prendrePartie(base, chloe, id, p('09T19:00', '09T21:00'), maintenant, reglage)).rejects.toThrow('Vous n’êtes pas disponible sur ces heures');
		expect(await prendrePartie(base, chloe, id, p('09T22:00', '10T06:00'), maintenant, reglage)).toBe('conclue');
	});

	it('la nuit (22 h à 7 h), la cloche sans sonnerie', async () => {
		const { base, alice, bruno, n, textesDe, avisDe } = await jeu();
		const id = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId: null }, maintenant, reglage);
		const envois = (await textesDe(n.chef)).length;
		await prendrePartie(base, bruno, id, p('09T18:00', '09T22:00'), '2026-11-02T23:00', reglage);
		expect(await textesDe(n.chef)).toHaveLength(envois);
		expect(await avisDe(n.chef)).toEqual(['recue', 'recue']);
	});
});

describe('se libérer, annuler', () => {
	it('désistement : la partie revient à la demande d’origine, ses heures recollées ; le demandeur et les libres sont prévenus', async () => {
		const { base, chloe, n, ouverte, parties, demande, textesDe } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage);
		const [partie] = await parties(origine);
		await desister(base, chloe, partie!.id, maintenant, reglage);
		expect(await demande(partie!.id)).toMatchObject({ etat: 'annulee', motif: 'Désistement' });
		expect(await demande(origine)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([nuitLundi9]), debut: nuitLundi9.debut });
		expect((await textesDe(n.alice)).at(-1)).toBe('Chloe Test, du lundi 9 novembre, 22 h au mardi 10 novembre, 2 h. Vous redevenez responsable.');
		expect((await textesDe(n.bruno)).at(-1)).toBe('Alice Test est de nouveau sans remplaçant, du lundi 9 novembre, 22 h au mardi 10 novembre, 2 h');
		// Les heures se reprennent.
		expect(await prendrePartie(base, chloe, origine, p('09T23:00', '10T01:00'), maintenant, reglage)).toBe('conclue');
	});

	it('refus du chef : la partie revient, le remplaçant écarté ne la revoit pas', async () => {
		const { base, bruno, elodie, ouverte, parties, demande, destinataires, n } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, bruno, origine, p('09T18:00', '09T22:00'), maintenant, reglage);
		const [partie] = await parties(origine);
		await refuserValidation(base, elodie, partie!.id, 'Pas cette fois', maintenant, reglage);
		expect(await demande(partie!.id)).toMatchObject({ etat: 'annulee', motif: 'Pas cette fois' });
		expect(await demande(origine)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([nuitLundi9]) });
		expect(await destinataires(origine)).toContain(n.bruno);
		expect((await base.select().from(destinataireRemplacement).where(and(eq(destinataireRemplacement.demandeId, origine), isNotNull(destinataireRemplacement.refuseLe)))).map((x) => x.personneId)).toEqual([n.bruno]);
	});

	it('entièrement pourvue, puis un désistement : elle repart en attente', async () => {
		const { base, chef, chloe, ouverte, parties, demande } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T06:00'), maintenant, reglage);
		await prendrePartie(base, chef, origine, p('09T18:00', '09T22:00'), maintenant, reglage);
		expect((await demande(origine)).etat).toBe('conclue');
		const [partie] = await parties(origine);
		await desister(base, chloe, partie!.id, maintenant, reglage);
		expect(await demande(origine)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([p('09T22:00', '10T06:00')]), debut: '2026-11-09T22:00' });
	});

	it('annulée par le demandeur ou un chef : le reste seul ; une partie qui se libère ensuite ne repart pas', async () => {
		const { base, alice, elodie, chloe, n, ouverte, parties, demande, textesDe } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage);
		await annulerDemande(base, alice, origine, maintenant, reglage);
		expect((await demande(origine)).etat).toBe('annulee');
		const [partie] = await parties(origine);
		expect(partie!.etat).toBe('conclue');
		await desister(base, chloe, partie!.id, maintenant, reglage);
		expect(await demande(origine)).toMatchObject({ etat: 'annulee', periodes: JSON.stringify([p('09T18:00', '09T22:00'), p('10T02:00', '10T06:00')]) });
		expect((await textesDe(n.alice)).at(-1)).toBe('Chloe Test, du lundi 9 novembre, 22 h au mardi 10 novembre, 2 h. Vous redevenez responsable.');
		// Par un chef : de même.
		const autre = await demanderRemplacement(base, alice, { periodes: [nuitMardi10], cibleId: null }, maintenant, reglage);
		await prendrePartie(base, chloe, autre, p('10T18:00', '10T20:00'), maintenant, reglage);
		await annulerDemande(base, elodie, autre, maintenant, reglage);
		expect((await parties(autre))[0]!.etat).toBe('conclue');
		// Entièrement pourvue, rien à annuler : une partie après l'autre.
		const pleine = await demanderRemplacement(base, alice, { periodes: [p('12T18:00', '13T06:00')], cibleId: null }, maintenant, reglage);
		await prendrePartie(base, chloe, pleine, p('12T18:00', '12T20:00'), maintenant, reglage);
		await prendrePartie(base, chloe, pleine, p('12T20:00', '13T06:00'), maintenant, reglage);
		await expect(annulerDemande(base, elodie, pleine, maintenant, reglage)).rejects.toThrow('Tout est pris. Annulez les parties une par une');
		await expect(annulerDemande(base, alice, pleine, maintenant, reglage)).rejects.toThrow('Tout est pris. Demandez aux remplaçants de se désister');
	});

	it('départ du remplaçant d’une partie : elle redevient à pourvoir, comme un désistement ; le titulaire et les autres sont prévenus', async () => {
		const { base, bruno, chef, chloe, n, ouverte, parties, demande, textesDe } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage);
		await prendrePartie(base, chloe, origine, p('10T03:00', '10T04:00'), maintenant, reglage);
		await changerStatut(base, base.photos, chef, n.chloe, 'parti', maintenant);
		expect((await parties(origine)).map((x) => [x.etat, x.motif])).toEqual([
			['annulee', 'Départ du remplaçant'],
			['annulee', 'Départ du remplaçant']
		]);
		expect(await demande(origine)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([nuitLundi9]), debut: nuitLundi9.debut });
		expect(await textesDe(n.alice)).toContain('Départ de votre remplaçant, du lundi 9 novembre, 22 h au mardi 10 novembre, 2 h. Vous redevenez responsable.');
		expect((await textesDe(n.bruno)).at(-1)).toBe('De nouveau à pourvoir après un départ, du lundi 9 novembre, 22 h au mardi 10 novembre, 2 h et mardi 10 novembre, de 3 h à 4 h');
		expect(await prendrePartie(base, bruno, origine, p('09T23:00', '10T01:00'), maintenant, reglage)).toBe('a_valider');
	});
});

describe('expiration morceau par morceau', () => {
	it('chaque morceau non pris expire à son début ; à 22 h, on prend encore la fin de nuit', async () => {
		const { base, bruno, chloe, n, ouverte, demande, textesDe } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T20:00', '10T02:00'), maintenant, reglage);
		// À 18 h, la fin de nuit (le lendemain) est aussi relancée.
		expect(await remplacementsDuMoment(base, '2026-11-09T18:00')).toEqual({ expirees: 1, relances: 1 });
		expect(await demande(origine)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([p('10T02:00', '10T06:00')]), debut: '2026-11-10T02:00' });
		expect(await textesDe(n.alice)).toContain('lundi 9 novembre, de 18 h à 20 h, le titulaire reste responsable');
		expect(await prendrePartie(base, bruno, origine, p('10T03:00', '10T06:00'), '2026-11-09T22:00', reglage)).toBe('a_valider');
		expect(await remplacementsDuMoment(base, '2026-11-10T02:00')).toEqual({ expirees: 1, relances: 0 });
		expect((await demande(origine)).etat).toBe('expiree');
	});

	it('une demande sur plusieurs nuits : les nuits suivantes restent ouvertes', async () => {
		const { base, alice, demande } = await jeu();
		const id = await demanderRemplacement(base, alice, { periodes: [nuitLundi9, nuitMardi10], cibleId: null }, maintenant, reglage);
		// La nuit du mardi, le lendemain, est relancée en même temps.
		expect(await remplacementsDuMoment(base, '2026-11-09T18:00')).toEqual({ expirees: 1, relances: 1 });
		expect(await demande(id)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([nuitMardi10]), debut: nuitMardi10.debut });
		expect(await remplacementsDuMoment(base, '2026-11-10T18:00')).toEqual({ expirees: 1, relances: 0 });
		expect((await demande(id)).etat).toBe('expiree');
	});
});

describe('les écrans', () => {
	it('la demande montre où on en est : périodes demandées, parties prises, reste ; et ce que je peux prendre', async () => {
		const { base, alice, bruno, chloe, ouverte } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), maintenant, reglage);
		const vue = await demandeVue(base, alice, origine, maintenant, reglage);
		expect(vue.demande!.partage).toEqual({
			demandees: [nuitLundi9],
			parties: [{ id: expect.any(Number), periodes: [p('09T22:00', '10T02:00')], prenom: 'Chloe', nom: 'Test', etat: 'conclue' }],
			reste: [p('09T18:00', '09T22:00'), p('10T02:00', '10T06:00')],
			libresPourMoi: []
		});
		// Dans la liste, « Accepter » et « Une partie », sans calculer les semaines ; la page dit où il est libre.
		const pourBruno = (await remplacementsDe(base, bruno, maintenant, reglage)).pourMoi.find((v) => v.id === origine)!;
		expect(pourBruno.gestes).toMatchObject({ accepter: true, prendrePartie: true });
		expect((await demandeVue(base, bruno, origine, maintenant, reglage)).demande!.partage!.libresPourMoi).toEqual([p('09T18:00', '09T22:00'), p('10T02:00', '10T06:00')]);
		// Une demande jamais partagée : le reste est toute la demande.
		const simple = await demanderRemplacement(base, alice, { periodes: [nuitMardi10], cibleId: null }, maintenant, reglage);
		expect((await demandeVue(base, bruno, simple, maintenant, reglage)).demande!.partage).toEqual({ demandees: [nuitMardi10], parties: [], reste: [nuitMardi10], libresPourMoi: [nuitMardi10] });
	});
});

describe('suites de la review', () => {
	it('reste expiré, puis désistement : les heures rendues se reprennent', async () => {
		const { base, chloe, bruno, ouverte, parties, demande } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T06:00'), maintenant, reglage);
		await remplacementsDuMoment(base, '2026-11-09T18:00');
		expect((await demande(origine)).etat).toBe('expiree');
		const [partie] = await parties(origine);
		await desister(base, chloe, partie!.id, '2026-11-09T19:00', reglage);
		expect(await demande(origine)).toMatchObject({ etat: 'attente', periodes: JSON.stringify([p('09T22:00', '10T06:00')]), debut: '2026-11-09T22:00' });
		expect(await prendrePartie(base, bruno, origine, p('09T23:00', '10T01:00'), '2026-11-09T19:30', reglage)).toBe('a_valider');
	});

	it('cloche : une demande entièrement pourvue par d’autres ne compte plus dans les non lues', async () => {
		const { base, chef, chloe, bruno, ouverte } = await jeu();
		const origine = await ouverte();
		expect((await filDeNotifications(base, bruno, maintenant)).nonLues).toBe(1);
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T06:00'), maintenant, reglage);
		await prendrePartie(base, chef, origine, p('09T18:00', '09T22:00'), maintenant, reglage);
		const fil = await filDeNotifications(base, bruno, maintenant);
		expect(fil.nonLues).toBe(0);
		expect(fil.lignes.filter((l) => l.type === 'remplacement').every((l) => 'issue' in l && l.issue === 'Prise')).toBe(true);
	});

	it('cloche : un avis dit la période dont il parle, pas les périodes actuelles de la demande', async () => {
		const { base, alice } = await jeu();
		await demanderRemplacement(base, alice, { periodes: [nuitLundi9, nuitMardi10], cibleId: null }, maintenant, reglage);
		await remplacementsDuMoment(base, '2026-11-09T18:00');
		const lignes = (await filDeNotifications(base, alice, '2026-11-09T18:05')).lignes.filter((l) => l.type === 'remplacement');
		const texte = (quoi: string) => lignes.filter((l) => 'quoi' in l && l.quoi === quoi).map((l) => ('texte' in l ? l.texte : ''));
		expect(texte('expiree')).toEqual(['Alice Test, nuit du lundi 9 novembre']);
		expect(texte('relance')).toEqual(['Alice Test, nuit du mardi 10 novembre']);
	});

	it('le reste d’une demande partagée se dit par ses heures : liste, cloche, relance', async () => {
		const { base, alice, bruno, chloe, n, ouverte, textesDe } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T18:00', '09T20:00'), maintenant, reglage);
		const reste = 'du lundi 9 novembre, 20 h au mardi 10 novembre, 6 h';
		expect((await remplacementsDe(base, alice, maintenant, reglage)).miennes.find((v) => v.id === origine)!.texte).toBe(reste);
		expect((await filDeNotifications(base, bruno, maintenant)).lignes.map((l) => ('texte' in l ? l.texte : ''))).toContain(`Alice Test, ${reste}`);
		await remplacementsDuMoment(base, '2026-11-08T08:00');
		expect((await textesDe(n.alice)).at(-1)).toBe(`Personne n’a encore accepté votre demande, ${reste}`);
	});

	it('entièrement pourvue : dite par ses périodes demandées ; plus aucune partie en cours, elle est close', async () => {
		const { base, alice, bruno, chloe, elodie, ouverte, parties, demande } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, bruno, origine, p('09T18:00', '09T22:00'), maintenant, reglage);
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T06:00'), maintenant, reglage);
		expect((await remplacementsDe(base, alice, maintenant, reglage)).miennes.find((v) => v.id === origine)).toMatchObject({ etat: 'conclue', texte: 'du lundi 9 novembre, 18 h au mardi 10 novembre, 6 h' });
		// La partie à valider expire à son début : celle de Chloé tient, la demande reste pourvue.
		await remplacementsDuMoment(base, '2026-11-09T18:00');
		expect((await demande(origine)).etat).toBe('conclue');
		// Le chef annule la partie de Chloé : Alice redevient d'astreinte, la demande ne reste pas « Conclue ».
		const prise = (await parties(origine)).find((x) => x.etat === 'conclue')!;
		await annulerDemande(base, elodie, prise.id, '2026-11-09T19:00', reglage);
		expect((await demande(prise.id)).etat).toBe('annulee');
		expect(await demande(origine)).toMatchObject({ etat: 'annulee', motif: 'Plus aucune partie prise' });
	});

	it('une fête rend les parties inutiles : elles sont annulées, et la demande entièrement pourvue avec elles', async () => {
		const { base, chef, chloe, ouverte, parties, demande } = await jeu();
		const origine = await ouverte();
		await prendrePartie(base, chloe, origine, p('09T18:00', '09T22:00'), maintenant, reglage);
		await prendrePartie(base, chef, origine, p('09T22:00', '10T06:00'), maintenant, reglage);
		const equipe2 = (await base.select().from(equipe).orderBy(equipe.ordreRotation))[1]!.id;
		// La nuit du lundi passe à l'équipe 2 : Alice n'est plus d'astreinte.
		expect(await enregistrerFete(base, chef, { nom: 'Loto', debut: '2026-11-09T18:00', fin: '2026-11-10T06:00', equipeId: equipe2 }, maintenant, reglage, true)).toMatchObject({ id: expect.any(Number) });
		expect((await parties(origine)).map((x) => x.etat)).toEqual(['annulee', 'annulee']);
		expect((await demande(origine)).etat).toBe('annulee');
	});

	it('une demande sur plusieurs nuits est relancée la veille de chaque nuit, une fois par jour', async () => {
		const { base, alice, n, textesDe } = await jeu();
		await demanderRemplacement(base, alice, { periodes: [nuitLundi9, nuitMardi10], cibleId: null }, maintenant, reglage);
		expect(await remplacementsDuMoment(base, '2026-11-08T08:00')).toEqual({ expirees: 0, relances: 1 });
		expect((await textesDe(n.alice)).at(-1)).toBe('Personne n’a encore accepté votre demande, nuit du lundi 9 novembre');
		expect(await remplacementsDuMoment(base, '2026-11-08T08:10')).toEqual({ expirees: 0, relances: 0 });
		expect(await remplacementsDuMoment(base, '2026-11-09T07:50')).toEqual({ expirees: 0, relances: 0 });
		expect(await remplacementsDuMoment(base, '2026-11-09T08:00')).toEqual({ expirees: 0, relances: 1 });
		expect((await textesDe(n.alice)).at(-1)).toBe('Personne n’a encore accepté votre demande, nuit du mardi 10 novembre');
	});

	it('armement : recalculé quand une partie est prise, puis retirée', async () => {
		const { base, chloe, alice, parties } = await jeu();
		const quand = '2026-11-05T10:00';
		const origine = await demanderRemplacement(base, alice, { periodes: [nuitLundi9], cibleId: null }, quand, reglage);
		const morceaux = async () => (await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, nuitLundi9.debut))).map((x) => x.debut).sort();
		await prendrePartie(base, chloe, origine, p('09T22:00', '10T02:00'), quand, reglage);
		expect(await morceaux()).toEqual(['2026-11-09T18:00', '2026-11-09T22:00', '2026-11-10T02:00']);
		const [partie] = await parties(origine);
		await desister(base, chloe, partie!.id, quand, reglage);
		expect(await morceaux()).toEqual(['2026-11-09T18:00']);
	});
});
