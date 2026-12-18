import { afterEach, describe, expect, it, vi } from 'vitest';
import { locaux, preparer } from '../../../echanges/de-test.ts';
import { POST } from './+server';

/* eslint-disable @typescript-eslint/no-explicit-any */
const requete = (corps: unknown) => new Request('http://x/moi/notifications/echec', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });

afterEach(() => vi.restoreAllMocks());

describe('/moi/notifications/echec', () => {
	it('une activation échouée ou lente : une ligne au journal avec l’étape, le navigateur et si l’appli est installée, rien d’autre', async () => {
		const { base, alice } = await preparer();
		const journal = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const reponse = await (POST as any)({ locals: locaux(base, alice), request: requete({ etape: 'service', navigateur: 'chrome', installee: false, endpoint: 'https://fcm.googleapis.com/x' }) });
		expect(reponse.status).toBe(204);
		await (POST as any)({ locals: locaux(base, alice), request: requete({ etape: 'autorisation-lente', navigateur: 'samsung', installee: true }) });
		expect(journal.mock.calls).toEqual([['Activation des notifications, étape service, chrome, navigateur'], ['Activation des notifications, étape autorisation-lente, samsung, appli installée']]);
	});

	it('une étape ou un navigateur inconnus sont dits inconnus ; sans connexion, rien', async () => {
		const { base, alice } = await preparer();
		const journal = vi.spyOn(console, 'warn').mockImplementation(() => {});
		await (POST as any)({ locals: locaux(base, alice), request: requete({ etape: 'n’importe quoi', navigateur: 'Mozilla/5.0 Julie' }) });
		await (POST as any)({ locals: locaux(base, alice), request: new Request('http://x', { method: 'POST', body: 'pas du JSON' }) });
		expect(journal.mock.calls).toEqual([['Activation des notifications, étape inconnue, inconnue, navigateur'], ['Activation des notifications, étape inconnue, inconnue, navigateur']]);
		await expect((POST as any)({ locals: locaux(base, null), request: requete({ etape: 'service' }) })).rejects.toMatchObject({ status: 401 });
		expect(journal).toHaveBeenCalledTimes(2);
	});
});
