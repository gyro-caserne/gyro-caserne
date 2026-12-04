import { afterEach, describe, expect, it, vi } from 'vitest';
import { locaux, preparer } from '../../../echanges/de-test.ts';
import { POST } from './+server';

/* eslint-disable @typescript-eslint/no-explicit-any */
const requete = (corps: unknown) => new Request('http://x/moi/notifications/echec', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });

afterEach(() => vi.restoreAllMocks());

describe('/moi/notifications/echec', () => {
	it('une activation échouée : une ligne au journal avec l’étape seulement', async () => {
		const { base, alice } = await preparer();
		const journal = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const reponse = await (POST as any)({ locals: locaux(base, alice), request: requete({ etape: 'service', endpoint: 'https://fcm.googleapis.com/x' }) });
		expect(reponse.status).toBe(204);
		expect(journal.mock.calls).toEqual([['Activation des notifications échouée, étape service']]);
	});

	it('une étape inconnue est dite inconnue ; sans connexion, rien', async () => {
		const { base, alice } = await preparer();
		const journal = vi.spyOn(console, 'warn').mockImplementation(() => {});
		await (POST as any)({ locals: locaux(base, alice), request: requete({ etape: 'n’importe quoi' }) });
		await (POST as any)({ locals: locaux(base, alice), request: new Request('http://x', { method: 'POST', body: 'pas du JSON' }) });
		expect(journal.mock.calls).toEqual([['Activation des notifications échouée, étape inconnue'], ['Activation des notifications échouée, étape inconnue']]);
		await expect((POST as any)({ locals: locaux(base, null), request: requete({ etape: 'service' }) })).rejects.toMatchObject({ status: 401 });
		expect(journal).toHaveBeenCalledTimes(2);
	});
});
