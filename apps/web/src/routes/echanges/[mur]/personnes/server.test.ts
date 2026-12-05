import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { personne, profil } from '@gyro-caserne/socle';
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
		// Une personne d'un profil extérieur, même avec le mur ouvert : pas de liste nominative des agents.
		const [exterieur] = await base.select().from(profil).where(eq(profil.typePersonne, 'exterieur'));
		await base.update(profil).set({ mursOuverts: JSON.stringify({ vie: 'ecriture' }) }).where(eq(profil.id, exterieur!.id));
		const [eve] = await base.insert(personne).values({ email: 'eve@exemple.fr', prenom: 'Ève', nom: 'Réserve', profilId: exterieur!.id }).returning();
		await expect(lire(locaux(base, { type: 'personne', id: eve!.id }), 'vie')).rejects.toMatchObject({ status: 403 });
	});
});
