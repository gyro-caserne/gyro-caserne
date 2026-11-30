import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import centre from '$centre';
import { aptitude, aptitudeAgent, chargerJeuDeDepart, equipe, personne, profil, recalculerGardes } from '@gyro-caserne/socle';
import { baseDeTest } from '@gyro-caserne/socle/base-de-test';
import { actions as nouveau } from '../../routes/agents/nouveau/+page.server';
import { POST as operation } from '../../routes/agents/fichier/operation/+server';
import { actions as armement } from '../../routes/reglages/armement/+page.server';
import { actions as fiche } from '../../routes/agents/[id]/+page.server';
import { etRecalculer } from './gardes.ts';

vi.mock('@gyro-caserne/socle', async (original) => ({ ...(await original<typeof import('@gyro-caserne/socle')>()), recalculerGardes: vi.fn(async () => {}) }));

// Les routes branchées sur l'armement des gardes le recalculent après la réponse, en arrière-plan (décision 0052).
const super_ = { type: 'super', email: 'admin@exemple.fr' } as const;
async function preparer() {
	vi.mocked(recalculerGardes).mockClear();
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centre);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const [alice] = await base.insert(personne).values({ email: 'alice@exemple.fr', prenom: 'Alice', nom: 'Martin', profilId: agent!.id }).returning();
	const [equipe1] = await base.select().from(equipe).where(eq(equipe.ordreRotation, 1));
	const taches: Promise<unknown>[] = [];
	const locals = { base, basePhotos: base.photos, acteur: super_, superAdmins: ['admin@exemple.fr'], enArrierePlan: (p: Promise<unknown>) => taches.push(p) };
	return { base, locals, taches, agent: agent!, alice: alice!, equipe1: equipe1! };
}
const formulaire = (corps: Record<string, string> | [string, string][]) => new Request('http://x', { method: 'POST', body: new URLSearchParams(corps) });
const periodes = () => vi.mocked(recalculerGardes).mock.calls.map((c) => c[3]);

describe('le recalcul de l’armement des gardes après un fait', () => {
	it('etRecalculer : après le geste, en arrière-plan, avec les jours touchés (tirés du résultat au besoin) ; un échec se lit sous son nom', async () => {
		const { locals, taches } = await preparer();
		expect(await etRecalculer(locals as never, Promise.resolve({ debut: '2026-12-01', fin: '2026-12-02' }), (r) => [{ debut: `${r.debut}T00:00`, fin: `${r.fin}T00:00` }])).toEqual({ debut: '2026-12-01', fin: '2026-12-02' });
		expect(periodes()).toEqual([[{ debut: '2026-12-01T00:00', fin: '2026-12-02T00:00' }]]);
		await expect(etRecalculer(locals as never, Promise.reject(new Error('refus')))).rejects.toThrow('refus');
		expect(recalculerGardes).toHaveBeenCalledOnce();
		vi.mocked(recalculerGardes).mockRejectedValueOnce(new TypeError('coupure'));
		const erreur = vi.spyOn(console, 'error').mockImplementation(() => {});
		await etRecalculer(locals as never, Promise.resolve(1));
		await Promise.all(taches);
		expect(erreur.mock.calls).toEqual([['Armement des gardes non recalculé', 'TypeError']]);
		erreur.mockRestore();
	});

	it('un agent ajouté avec une équipe : recalcul ; sans équipe : rien', async () => {
		const { locals, agent, equipe1 } = await preparer();
		await (nouveau.default as never as (e: unknown) => Promise<unknown>)({ locals, request: formulaire({ email: 'bob@exemple.fr', prenom: 'Bob', nom: 'Durand', profilId: String(agent.id), equipeId: String(equipe1.id) }) }).catch(() => null);
		expect(periodes()).toEqual([undefined]);
		await (nouveau.default as never as (e: unknown) => Promise<unknown>)({ locals, request: formulaire({ email: 'eve@exemple.fr', prenom: 'Eve', nom: 'Durand', profilId: String(agent.id), equipeId: '' }) }).catch(() => null);
		expect(recalculerGardes).toHaveBeenCalledOnce();
	});

	it('le fichier de l’effectif : une opération d’équipe ou de statut recalcule, une nomination non', async () => {
		const { locals, alice, equipe1 } = await preparer();
		const envoyer = (op: object) => (operation as never as (e: unknown) => Promise<Response>)({ locals, request: new Request('http://x', { method: 'POST', body: JSON.stringify({ operation: op, nouvelles: {} }), headers: { 'content-type': 'application/json' } }) });
		expect((await envoyer({ ligne: 2, type: 'equipe', personneId: alice.id, equipeId: equipe1.id })).status).toBe(200);
		expect(recalculerGardes).toHaveBeenCalledOnce();
		expect((await envoyer({ ligne: 3, type: 'statut', personneId: alice.id, statut: 'stagiaire' })).status).toBe(200);
		expect(recalculerGardes).toHaveBeenCalledTimes(2);
		await envoyer({ ligne: 4, type: 'terminer', personneId: alice.id, attributionId: 999 });
		expect(recalculerGardes).toHaveBeenCalledTimes(2);
	});

	it('le réglage d’armement et du témoin', async () => {
		const { locals } = await preparer();
		await (armement.enregistrer as never as (e: unknown) => Promise<unknown>)({ locals, request: formulaire([['temoin', 'VSAV']]) });
		expect(recalculerGardes).toHaveBeenCalledOnce();
	});

	it('une aptitude modifiée : l’ancienne période et la nouvelle (expiration avancée)', async () => {
		const { base, locals, alice } = await preparer();
		const [ca1] = await base.select().from(aptitude).where(eq(aptitude.nom, 'CA1'));
		await base.insert(aptitudeAgent).values({ personneId: alice.id, aptitudeId: ca1!.id, obtenueLe: '2020-01-01', expireLe: '2030-12-31' });
		const r = await (fiche.aptitude as never as (e: unknown) => Promise<unknown>)({ locals, params: { id: String(alice.id) }, request: formulaire({ aptitudeId: String(ca1!.id), obtenueLe: '2020-01-01', expireLe: '2026-12-05' }) });
		expect(r).toMatchObject({ message: 'Aptitude enregistrée' });
		expect(periodes()).toEqual([[
			{ debut: '2019-12-31T00:00', fin: '2026-12-07T00:00' },
			{ debut: '2019-12-31T00:00', fin: '2031-01-02T00:00' }
		]]);
	});
});
