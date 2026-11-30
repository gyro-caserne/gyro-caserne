import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import { aptitudesCouvertes, armement, armementDuCentre, enginTemoin, enregistrerArmement, postesTenus, lireArmement, postesDe, type Poste } from '../src/armement.ts';
import { creerTypeEngin } from '../src/fiches.ts';
import { RefusDroit, DonneeInvalide } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { aptitude, attribution, personne, profil, reglageArmement, responsabilite } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const FPT = { ca2: 1, ca1: 0, ce: 2, cod1: 1, agent: 2 };
const qui = (id: number, ...postes: Poste[]) => ({ id, postes: new Set<Poste>(['agent', ...postes]) });

describe('FPT armé : six postes distincts, une personne par poste', () => {
	it('armé avec un CA tout engins, un conducteur, deux CE et deux agents', () => {
		const equipe = [qui(1, 'ca2', 'ca1', 'ce'), qui(2, 'cod1'), qui(3, 'ce'), qui(4, 'ce'), qui(5), qui(6)];
		expect(armement(FPT, equipe)).toEqual({ arme: true, manque: [] });
	});

	it('une même personne ne tient pas deux postes : le CA conducteur ne conduit pas en plus', () => {
		const equipe = [qui(1, 'ca2', 'ca1', 'ce', 'cod1'), qui(3, 'ce'), qui(4, 'ce'), qui(5), qui(6)];
		expect(armement(FPT, equipe)).toEqual({ arme: false, manque: ['cod1'] });
	});

	it('un plus qualifié tient un poste en dessous : CA en CE, CE en agent', () => {
		const equipe = [qui(1, 'ca2', 'ca1', 'ce'), qui(2, 'ca2', 'ca1', 'ce'), qui(3, 'cod1'), qui(4, 'ce'), qui(5, 'ce'), qui(6, 'ce')];
		expect(armement(FPT, equipe).arme).toBe(true);
	});

	it('cherche la bonne répartition : l’ordre des présents ne compte pas', () => {
		// Le seul CA2 est aussi le seul conducteur possible pour personne d'autre : le calcul ne le gaspille pas en agent.
		const equipe = [qui(5), qui(1, 'ca2', 'ca1', 'ce'), qui(6, 'ce'), qui(2, 'cod1', 'ce'), qui(4, 'ce'), qui(3)];
		expect(armement(FPT, equipe).arme).toBe(true);
	});

	it('le poste de chacun dans la meilleure répartition ; en plus : aucun poste', () => {
		const equipe = [qui(5), qui(1, 'ca2', 'ca1', 'ce'), qui(6, 'ce'), qui(2, 'cod1', 'ce'), qui(4, 'ce'), qui(3), qui(7)];
		const tenus = postesTenus(FPT, equipe);
		expect([1, 2, 4, 6].map((id) => tenus.get(id))).toEqual(['ca2', 'cod1', 'ce', 'ce']);
		expect([3, 5, 7].map((id) => tenus.get(id) ?? null).sort()).toEqual(['agent', 'agent', null]);
	});

	it('trop peu de monde : ce qui manque, du plus qualifié au moins', () => {
		expect(armement(FPT, [qui(2, 'cod1'), qui(5)])).toEqual({ arme: false, manque: ['ca2', 'ce', 'ce', 'agent'] });
	});

	it('les postes d’un agent selon ses aptitudes : le COD2 tient le poste COD1, le CA1 tient CE', () => {
		const niveaux = { ca2: 1, ca1: 2, ce: 3, equipier: null, cod1: 4, cod2: 5 };
		expect([...postesDe(niveaux, new Set([5]))].sort()).toEqual(['agent', 'cod1']);
		expect([...postesDe(niveaux, new Set([2]))].sort()).toEqual(['agent', 'ca1', 'ce']);
		expect([...postesDe(niveaux, new Set([1, 4]))].sort()).toEqual(['agent', 'ca1', 'ca2', 'ce', 'cod1']);
		expect([...postesDe({ ...niveaux, cod2: null }, new Set([5]))]).toEqual(['agent']);
	});

	it('le niveau équipier ne change rien à l’armement : tout agent tient le poste agent', () => {
		const niveaux = { ca2: 1, ca1: 2, ce: 3, equipier: 6, cod1: 4, cod2: 5 };
		expect([...postesDe(niveaux, new Set([6]))]).toEqual(['agent']);
		expect([...postesDe(niveaux, new Set())]).toEqual(['agent']);
	});

	it('pour un remplacement, la chaîne des niveaux : CA2, CA1, CE, équipier ; COD2, COD1', () => {
		const niveaux = { ca2: 1, ca1: 2, ce: 3, equipier: 6, cod1: 4, cod2: 5 };
		const couvertes = (ids: number[]) => [...aptitudesCouvertes(niveaux, new Set(ids))].sort((a, b) => a - b);
		expect(couvertes([1])).toEqual([1, 2, 3, 6]);
		expect(couvertes([2])).toEqual([2, 3, 6]);
		expect(couvertes([3])).toEqual([3, 6]);
		expect(couvertes([6])).toEqual([6]);
		expect(couvertes([5])).toEqual([4, 5]);
		expect(couvertes([4])).toEqual([4]);
		// Une aptitude reliée à aucun niveau ne couvre qu'elle-même.
		expect(couvertes([9])).toEqual([9]);
		// Le niveau équipier sans aptitude : le CE ne couvre que lui-même.
		expect([...aptitudesCouvertes({ ...niveaux, equipier: null }, new Set([3]))]).toEqual([3]);
	});
});

describe('réglages de l’armement', () => {
	async function jeu() {
		const base = await baseDeTest();
		await chargerJeuDeDepart(base, centreExemple);
		const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
		const [p] = await base.insert(personne).values({ email: 'chef@exemple.fr', prenom: 'Chef', nom: 'Test', profilId: agent!.id }).returning();
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.systeme, 'chef_centre'));
		await base.insert(attribution).values({ personneId: p!.id, responsabiliteId: r!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		const [a] = await base.insert(personne).values({ email: 'alice@exemple.fr', prenom: 'Alice', nom: 'Test', profilId: agent!.id }).returning();
		const id = async (nom: string) => (await base.select().from(aptitude).where(eq(aptitude.nom, nom)))[0]!.id;
		return { base, chef: { type: 'personne', id: p!.id } as const, alice: { type: 'personne', id: a!.id } as const, id };
	}

	it('par défaut : VSAV, VTU et FPT ; les niveaux reliés aux aptitudes du même nom', async () => {
		const { base, id } = await jeu();
		const r = await lireArmement(base);
		expect(r.engins).toEqual([
			{ nom: 'VSAV', postes: { ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 } },
			{ nom: 'VTU', postes: { ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 } },
			{ nom: 'FPT', postes: FPT }
		]);
		expect(r.niveaux).toEqual({ ca2: await id('CA2'), ca1: await id('CA1'), ce: await id('CE'), equipier: null, cod1: await id('COD1'), cod2: await id('COD2') });
	});

	it('enregistrés par qui gère les listes ; refus sinon ; valeurs contrôlées', async () => {
		const { base, chef, alice, id } = await jeu();
		const r = await lireArmement(base);
		const voulu = { engins: r.engins.map((e) => (e.nom === 'FPT' ? { ...e, postes: { ...e.postes, agent: 3 } } : e)), niveaux: { ...r.niveaux, cod2: null } };
		await expect(enregistrerArmement(base, alice, voulu, '2026-11-01T10:00')).rejects.toThrow(RefusDroit);
		await enregistrerArmement(base, chef, voulu, '2026-11-01T10:00');
		expect(await lireArmement(base)).toEqual(voulu);
		await expect(enregistrerArmement(base, chef, { ...voulu, niveaux: { ...voulu.niveaux, ce: 9999 } }, '2026-11-01T10:00')).rejects.toThrow(DonneeInvalide);
		await expect(enregistrerArmement(base, chef, { ...voulu, engins: [{ nom: 'FPT', postes: { ...FPT, agent: 12 } }] }, '2026-11-01T10:00')).rejects.toThrow(DonneeInvalide);
		expect(await id('CE')).toBeGreaterThan(0);
	});

	it('le niveau équipier se règle comme les autres ; un réglage enregistré avant lui se lit sans équipier', async () => {
		const { base, chef, id } = await jeu();
		const r = await lireArmement(base);
		const voulu = { ...r, niveaux: { ...r.niveaux, equipier: await id('SAP') } };
		await enregistrerArmement(base, chef, voulu, '2026-11-01T10:00');
		expect((await lireArmement(base)).niveaux.equipier).toBe(await id('SAP'));
		const ancien = { engins: r.engins, niveaux: { ca2: r.niveaux.ca2, ca1: r.niveaux.ca1, ce: r.niveaux.ce, cod2: r.niveaux.cod2, cod1: r.niveaux.cod1 } };
		await base.update(reglageArmement).set({ valeur: JSON.stringify(ancien) });
		expect((await lireArmement(base)).niveaux).toEqual({ ...ancien.niveaux, equipier: null });
	});
	it('un type ajouté par le centre a son armement : CA 1 agrès, CE et agent tant qu’il n’est pas réglé', async () => {
		const { base, chef } = await jeu();
		await creerTypeEngin(base, chef, 'CCF', '2026-11-01T10:00');
		const r = await armementDuCentre(base);
		expect(r.engins.map((e) => e.nom)).toEqual(['VSAV', 'VTU', 'FPT', 'CCF']);
		expect(r.engins[3]!.postes).toEqual({ ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 });
		// Le planning ne lit que le FPT : sa lecture ne change pas.
		expect((await lireArmement(base)).engins.map((e) => e.nom)).toEqual(['VSAV', 'VTU', 'FPT']);
		const voulu = { ...r, engins: r.engins.map((e) => (e.nom === 'CCF' ? { ...e, postes: { ...e.postes, cod1: 1 } } : e)) };
		await enregistrerArmement(base, chef, voulu, '2026-11-01T10:00');
		expect((await armementDuCentre(base)).engins[3]).toEqual({ nom: 'CCF', postes: { ca2: 0, ca1: 1, ce: 1, cod1: 1, agent: 1 } });
		// Un nom qui n'est pas un type du centre n'est pas gardé.
		await enregistrerArmement(base, chef, { ...voulu, engins: [...voulu.engins, { nom: 'INCONNU', postes: FPT }] }, '2026-11-01T10:00');
		expect((await armementDuCentre(base)).engins.map((e) => e.nom)).toEqual(['VSAV', 'VTU', 'FPT', 'CCF']);
	});

	it('l’engin témoin : le FPT par défaut, sinon le premier engin ; réglable parmi les engins du réglage', async () => {
		const { base, chef } = await jeu();
		const r = await lireArmement(base);
		expect(enginTemoin(r).nom).toBe('FPT');
		expect(enginTemoin({ ...r, engins: r.engins.filter((e) => e.nom !== 'FPT') }).nom).toBe('VSAV');
		// Un témoin qui n'est plus un engin du réglage : le défaut.
		expect(enginTemoin({ ...r, temoin: 'CCRM' }).nom).toBe('FPT');
		await enregistrerArmement(base, chef, { ...r, temoin: 'VSAV' }, '2026-11-01T10:00');
		const lu = await lireArmement(base);
		expect(lu.temoin).toBe('VSAV');
		expect(enginTemoin(lu)).toEqual({ nom: 'VSAV', postes: { ca2: 0, ca1: 1, ce: 1, cod1: 0, agent: 1 } });
		await expect(enregistrerArmement(base, chef, { ...r, temoin: 'INCONNU' }, '2026-11-01T10:00')).rejects.toThrow(new DonneeInvalide('Engin témoin inconnu'));
		// Un type ajouté par le centre peut être le témoin (le CCRM à Laillé).
		await creerTypeEngin(base, chef, 'CCRM', '2026-11-01T10:00');
		await enregistrerArmement(base, chef, { ...(await armementDuCentre(base)), temoin: 'CCRM' }, '2026-11-01T10:00');
		expect(enginTemoin(await lireArmement(base)).nom).toBe('CCRM');
		// Enregistrer sans dire le témoin le garde.
		await enregistrerArmement(base, chef, await armementDuCentre(base), '2026-11-01T10:00');
		expect((await lireArmement(base)).temoin).toBe('CCRM');
	});
});
