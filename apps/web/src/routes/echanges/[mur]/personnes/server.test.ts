import { describe, expect, it } from 'vitest';
import { locaux, preparer } from '../../de-test.ts';
import { GET } from './+server';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lire = (locals: unknown, mur: string) => (GET as any)({ locals, params: { mur } });

describe('les personnes à mentionner sur un mur', () => {
	it('celles qui voient le mur, sans soi, et le droit à @tous ; refusé à qui ne lit pas le mur ou n’est pas connecté', async () => {
		const { base, chef, alice, bruno, e1 } = await preparer();
		const reponse: Response = await lire(locaux(base, alice), `equipe:${e1.id}`);
		expect(reponse.headers.get('cache-control')).toBe('no-store');
		expect(await reponse.json()).toEqual({ personnes: [{ id: chef.id, prenom: 'Chef', nom: 'Test' }], tous: false });
		expect((await (await lire(locaux(base, chef), 'vie')).json()).tous).toBe(true);
		expect((await (await lire(locaux(base, chef), 'vie')).json()).personnes.map((p: { id: number }) => p.id).sort()).toEqual([alice.id, bruno.id].sort());
		await expect(lire(locaux(base, bruno), `equipe:${e1.id}`)).rejects.toMatchObject({ status: 403 });
		await expect(lire(locaux(base, bruno), 'inconnu')).rejects.toMatchObject({ status: 404 });
		await expect(lire({ base, acteur: null }, 'vie')).rejects.toMatchObject({ status: 401 });
	});
});
