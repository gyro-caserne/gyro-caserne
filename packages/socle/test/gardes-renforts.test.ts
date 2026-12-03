import { describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { gardesDuMatin } from '../src/gardes/reveil.ts';
import { demanderRemplacement } from '../src/remplacements/demandes.ts';
import { deciderRenfort, proposerRenfort, retirerRenfort } from '../src/gardes/renforts.ts';
import { recalculerGardes } from '../src/gardes/ecritures.ts';
import { besoinsDe, requeteBesoins } from '../src/gardes/lectures.ts';
import { demandeRemplacement } from '../src/schema.ts';
import { avisArmement, gardeArmement, renfortGarde, vacancesAgent } from '../src/schema.ts';
import { planningDe } from '../src/planning/annee.ts';
import { astreinteDe } from '../src/planning/astreinte.ts';
import { agendaDe, monLienAgenda } from '../src/planning/agenda.ts';
import { jeuGardes, maintenant, reglage } from './gardes-jeu.ts';

const VENDREDI = '2026-11-13T18:00';

async function jeu() {
	const j = await jeuGardes();
	await gardesDuMatin(j.base, '2026-11-09T07:50', reglage);
	await j.base.delete(avisArmement);
	const etat = async () => (await j.base.select().from(gardeArmement).where(eq(gardeArmement.debut, VENDREDI)))[0]!;
	const avis = async () => (await j.base.select().from(avisArmement).orderBy(asc(avisArmement.id))).map((a) => ({ personneId: a.personneId, titre: a.titre, texte: a.texte }));
	return { ...j, etat, avis };
}

describe('renforts « Je peux venir »', () => {
	it('proposé par un agent libre, confirmé par l’adjoint : la garde est armée ; le chef de centre, second, lit « Déjà traité par »', async () => {
		const { base, p, a, etat, avis } = await jeu();
		expect(JSON.parse((await etat()).candidats)).toContain(p.chloe);
		await proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage);
		expect(JSON.parse((await etat()).candidats)).not.toContain(p.chloe);
		expect(await avis()).toEqual([p.chef, p.adjoint].map((personneId) => ({ personneId, titre: 'Renfort proposé', texte: 'Chloe Test peut venir, nuit du vendredi 13 novembre, de 18 h à 6 h.' })));
		await expect(proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous avez déjà proposé de venir'));
		const [r] = await base.select().from(renfortGarde);
		await expect(deciderRenfort(base, a(p.bruno), r!.id, true, maintenant, reglage)).rejects.toThrow(RefusDroit);
		await deciderRenfort(base, a(p.adjoint), r!.id, true, maintenant, reglage);
		await expect(deciderRenfort(base, a(p.chef), r!.id, false, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Déjà traité par Adjoint Test'));
		expect(await etat()).toMatchObject({ arme: 1 });
		const lignes = await avis();
		expect(lignes).toContainEqual({ personneId: p.chloe, titre: 'Renfort confirmé', texte: 'Vous venez en renfort, nuit du vendredi 13 novembre, de 18 h à 6 h. Merci.' });
		expect(lignes.filter((x) => x.titre === 'Garde de nouveau armée').map((x) => x.personneId)).toEqual([p.chef, p.adjoint]);
	});

	it('retiré avant le début : le chef de garde est prévenu, la garde redevient non armée et l’urgence repart', async () => {
		const { base, p, a, etat, avis } = await jeu();
		await proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		await deciderRenfort(base, a(p.chef), r!.id, true, maintenant, reglage);
		await base.delete(avisArmement);
		await retirerRenfort(base, a(p.chloe), r!.id, '2026-11-10T09:00', reglage);
		expect(await etat()).toMatchObject({ arme: 0 });
		const lignes = await avis();
		// L'équipe 2 n'a pas de chef de garde : le chef de centre et l'adjoint.
		expect(lignes.filter((x) => x.titre === 'Renfort retiré').map((x) => x.personneId)).toEqual([p.chef, p.adjoint]);
		expect(lignes.filter((x) => x.titre === 'Garde non armée').length).toBe(2);
		await expect(retirerRenfort(base, a(p.chloe), r!.id, '2026-11-10T09:00', reglage)).rejects.toThrow(new DonneeInvalide('Ce renfort n’est plus en cours'));
	});

	it('refusé : à qui est d’astreinte, à un stagiaire, sur une garde armée ; décliné, l’agent l’apprend', async () => {
		const { base, p, a, avis } = await jeu();
		await expect(proposerRenfort(base, a(p.bruno), VENDREDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous ne pouvez pas venir sur cette garde'));
		await expect(proposerRenfort(base, a(p.hugo), VENDREDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Vous ne pouvez pas venir sur cette garde'));
		await expect(proposerRenfort(base, a(p.chloe), '2026-11-09T18:00', maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Cette garde est déjà armée'));
		await proposerRenfort(base, a(p.alice), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		await deciderRenfort(base, a(p.chef), r!.id, false, maintenant, reglage);
		expect(await avis()).toContainEqual({ personneId: p.alice, titre: 'Renfort non retenu', texte: 'Votre renfort n’est pas retenu, nuit du vendredi 13 novembre, de 18 h à 6 h.' });
	});

	it('confirmé : au planning (à part de l’équipe), sur la plaque et dans l’agenda de l’agent ; sans renfort, le planning ne change pas', async () => {
		const { base, p, a } = await jeu();
		expect(await planningDe(base, a(p.chloe), 2026, maintenant, reglage)).not.toHaveProperty('renforts');
		await proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		await deciderRenfort(base, a(p.chef), r!.id, true, maintenant, reglage);
		expect(await planningDe(base, a(p.chloe), 2026, maintenant, reglage)).toMatchObject({ renforts: [{ debut: VENDREDI, fin: '2026-11-14T06:00', nom: 'Chloe Test', moi: true }] });
		expect(await planningDe(base, a(p.bruno), 2026, maintenant, reglage)).toMatchObject({ renforts: [{ nom: 'Chloe Test', moi: false }] });
		expect((await astreinteDe(base, a(p.chloe), maintenant, reglage))?.renforts).toEqual([{ debut: VENDREDI, fin: '2026-11-14T06:00' }]);
		const lien = await monLienAgenda(base, a(p.chloe), maintenant);
		expect(await agendaDe(base, lien, maintenant, reglage)).toContain('SUMMARY:Renfort\r\n');
	});

	it('un renfort sur un morceau qui disparaît (court annulé) reste rattaché au morceau qu’il chevauche', async () => {
		const { base, p, a, conclu } = await jeu();
		// Dora remplacée de 20 h à 22 h par Hugo, stagiaire : un morceau à part.
		const court = await conclu(p.dora, p.hugo, '2026-11-13T20:00', '2026-11-13T22:00', { court: 1 });
		await recalculerGardes(base, maintenant, reglage);
		await proposerRenfort(base, a(p.chloe), '2026-11-13T20:00', maintenant, reglage);
		await base.update(demandeRemplacement).set({ etat: 'annulee' }).where(eq(demandeRemplacement.id, court));
		await recalculerGardes(base, maintenant, reglage);
		const besoins = async (id: number) => besoinsDe(await requeteBesoins(base, id, maintenant), id);
		// Seulement sur le morceau qu'il chevauche, pas sur les autres gardes.
		expect((await besoins(p.chloe)).filter((b) => b.mien).map((b) => [b.debut, b.mien!.etat])).toEqual([[VENDREDI, 'propose']]);
		expect((await besoins(p.chef)).find((b) => b.debut === VENDREDI)?.renforts).toMatchObject([{ nom: 'Chloe Test', etat: 'propose' }]);
	});

	it('une demande en attente ne vaut que pour les morceaux qu’elle couvre ; reçue, elle est montrée à qui l’a reçue', async () => {
		const { base, p, a } = await jeu();
		const id = await demanderRemplacement(base, a(p.bruno), { periodes: [{ debut: VENDREDI, fin: '2026-11-14T06:00' }], cibleId: null }, maintenant, reglage);
		const besoins = besoinsDe(await requeteBesoins(base, p.chloe, maintenant), p.chloe);
		expect(besoins.filter((b) => b.demande !== null).map((b) => [b.debut, b.demande])).toEqual([[VENDREDI, id]]);
	});

	it('garde commencée : plus de « Je peux venir » ni de proposition (nul ne pourrait la confirmer) ; les chefs la voient encore', async () => {
		const { base, p, a } = await jeu();
		const pendant = '2026-11-13T19:00';
		const carte = async (id: number) => besoinsDe(await requeteBesoins(base, id, pendant), id).find((b) => b.debut === VENDREDI);
		expect(await carte(p.chloe)).toBeUndefined();
		expect(await carte(p.chef)).toMatchObject({ chef: true, peutVenir: false });
		await expect(proposerRenfort(base, a(p.chloe), VENDREDI, pendant, reglage)).rejects.toThrow(new DonneeInvalide('Garde déjà commencée'));
		// À la minute du début, déjà trop tard.
		expect(besoinsDe(await requeteBesoins(base, p.chloe, VENDREDI), p.chloe).find((b) => b.debut === VENDREDI)).toBeUndefined();
		await expect(proposerRenfort(base, a(p.chloe), VENDREDI, VENDREDI, reglage)).rejects.toThrow(new DonneeInvalide('Garde déjà commencée'));
		expect(await base.select().from(renfortGarde)).toEqual([]);
	});

	it('décliné : pas de nouvelle proposition sur la même garde', async () => {
		const { base, p, a } = await jeu();
		await proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		await deciderRenfort(base, a(p.chef), r!.id, false, maintenant, reglage);
		await expect(proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('Votre renfort n’a pas été retenu sur cette garde'));
		expect(JSON.parse((await base.select().from(gardeArmement).where(eq(gardeArmement.debut, VENDREDI)))[0]!.candidats)).not.toContain(p.chloe);
	});

	it('la confirmation revérifie que l’agent est encore libre', async () => {
		const { base, p, a } = await jeu();
		await proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage);
		const [r] = await base.select().from(renfortGarde);
		await base.insert(vacancesAgent).values({ personneId: p.chloe, annee: 2026, debut: '2026-11-13', fin: '2026-11-13' });
		await expect(deciderRenfort(base, a(p.chef), r!.id, true, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('L’agent n’est plus libre sur cette garde'));
		expect((await base.select().from(renfortGarde))[0]!.etat).toBe('propose');
	});

	it('un seul renfort en cours par agent et par morceau, même à la même seconde (index unique)', async () => {
		const { base, p, equipes } = await jeu();
		const ligne = { personneId: p.chloe, debut: VENDREDI, fin: '2026-11-14T06:00', tranche: VENDREDI, trancheFin: '2026-11-14T06:00', equipeId: equipes[1]!, etat: 'propose' as const, creeLe: maintenant };
		await base.insert(renfortGarde).values(ligne);
		await expect(base.insert(renfortGarde).values(ligne)).rejects.toThrow();
		// Retiré, il peut proposer de nouveau.
		await base.update(renfortGarde).set({ etat: 'retire' });
		await base.insert(renfortGarde).values(ligne);
	});

	it('avant la mise en service, aucune carte', async () => {
		const { base, p } = await jeuGardes();
		await recalculerGardes(base, maintenant, reglage);
		expect((await base.select().from(gardeArmement)).length).toBeGreaterThan(0);
		expect(await requeteBesoins(base, p.chef, maintenant)).toEqual([]);
	});

	it('avant la mise en service, ni proposition ni décision', async () => {
		const { base, p, a, equipes } = await jeuGardes();
		await recalculerGardes(base, maintenant, reglage);
		await expect(proposerRenfort(base, a(p.chloe), VENDREDI, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('L’armement des gardes n’est pas encore en service'));
		const [r] = await base.insert(renfortGarde).values({ personneId: p.chloe, debut: VENDREDI, fin: '2026-11-14T06:00', tranche: VENDREDI, trancheFin: '2026-11-14T06:00', equipeId: equipes[1]!, etat: 'propose', creeLe: maintenant }).returning();
		await expect(deciderRenfort(base, a(p.chef), r!.id, true, maintenant, reglage)).rejects.toThrow(new DonneeInvalide('L’armement des gardes n’est pas encore en service'));
	});
});
