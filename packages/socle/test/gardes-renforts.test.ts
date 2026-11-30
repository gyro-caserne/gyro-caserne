import { describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { gardesDuMatin } from '../src/gardes/reveil.ts';
import { deciderRenfort, proposerRenfort, retirerRenfort } from '../src/gardes/renforts.ts';
import { avisArmement, gardeArmement, renfortGarde } from '../src/schema.ts';
import { planningDe } from '../src/planning/annee.ts';
import { astreinteDe } from '../src/planning/astreinte.ts';
import { agendaDe, monLienAgenda } from '../src/planning/agenda.ts';
import { jeuGardes, maintenant, reglage } from './gardes-jeu.ts';

const VENDREDI = '2026-11-13T18:00';

async function jeu() {
	const j = await jeuGardes();
	await gardesDuMatin(j.base, '2026-11-09T08:00', reglage);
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
});
