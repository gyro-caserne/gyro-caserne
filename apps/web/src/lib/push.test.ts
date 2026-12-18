import { afterEach, describe, expect, it, vi } from 'vitest';
import { activerPush, etatPush, navigateurDe, oublierCetAppareil } from './push.ts';

// Un navigateur abonné (ou non), avec la clé du serveur `cle` : de quoi suivre ce que l'appli lui demande.
function navigateur(abonne: boolean, cle = 'AQID') {
	const abonnement = abonne
		? { endpoint: 'https://fcm.googleapis.com/fcm/send/x', options: { applicationServerKey: new Uint8Array(atob(cle).split('').map((c) => c.charCodeAt(0))).buffer }, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'B', auth: 'a' } }), unsubscribe: vi.fn(async () => true) }
		: null;
	const nouveau = { endpoint: 'https://fcm.googleapis.com/fcm/send/neuf', options: {}, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/neuf', keys: { p256dh: 'B', auth: 'a' } }), unsubscribe: vi.fn() };
	const pushManager = { getSubscription: vi.fn(async () => abonnement), subscribe: vi.fn(async () => nouveau) };
	vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager }) }, userAgent: 'Test', maxTouchPoints: 0 });
	vi.stubGlobal('window', { PushManager: class {}, Notification: class {}, matchMedia: () => ({ matches: false }) });
	const autorisation = { permission: 'default' as NotificationPermission, requestPermission: vi.fn(async (_rappel?: (p: NotificationPermission) => void): Promise<NotificationPermission> => 'granted') };
	vi.stubGlobal('Notification', autorisation);
	const envois: { url: string; methode: string; corps: unknown }[] = [];
	const fetch = vi.fn(async (url: string, init: RequestInit) => (envois.push({ url, methode: init.method!, corps: JSON.parse(init.body as string) }), new Response('{}')));
	vi.stubGlobal('fetch', fetch);
	return { abonnement, pushManager, envois, autorisation, fetch };
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('push (navigateur)', () => {
	it('abonné : l’abonnement est renvoyé au serveur, qui le rattache à l’agent connecté', async () => {
		const { envois } = navigateur(true);
		expect(await etatPush('AQID')).toBe('actif');
		expect(envois).toMatchObject([{ methode: 'POST', corps: { endpoint: 'https://fcm.googleapis.com/fcm/send/x' } }]);
	});

	it('abonné avec une autre clé que celle du centre : réabonné avec la bonne', async () => {
		const { abonnement, pushManager, envois } = navigateur(true, 'AQID');
		expect(await etatPush('BAUG')).toBe('actif');
		expect(abonnement!.unsubscribe).toHaveBeenCalled();
		expect(pushManager.subscribe).toHaveBeenCalled();
		expect(envois).toMatchObject([{ methode: 'POST', corps: { endpoint: 'https://fcm.googleapis.com/fcm/send/neuf' } }]);
	});

	it('pas abonné : inactif, rien n’est envoyé', async () => {
		const { envois } = navigateur(false);
		expect(await etatPush('AQID')).toBe('inactif');
		expect(envois).toEqual([]);
	});

	it('à la déconnexion, l’appareil est oublié : le serveur le retire, le navigateur se désabonne', async () => {
		const { abonnement, envois } = navigateur(true);
		await oublierCetAppareil();
		expect(envois).toMatchObject([{ methode: 'DELETE', corps: { endpoint: 'https://fcm.googleapis.com/fcm/send/x' } }]);
		expect(abonnement!.unsubscribe).toHaveBeenCalled();
	});

	it('un service worker qui ne répond pas : indisponible, sans attendre indéfiniment', async () => {
		navigateur(false);
		vi.stubGlobal('navigator', { serviceWorker: { ready: new Promise(() => {}) }, userAgent: 'Test', maxTouchPoints: 0 });
		vi.useFakeTimers();
		const etat = etatPush('AQID');
		await vi.advanceTimersByTimeAsync(5000);
		expect(await etat).toBe('indisponible');
		const oubli = oublierCetAppareil();
		await vi.advanceTimersByTimeAsync(5000);
		await expect(oubli).resolves.toBeUndefined();
		vi.useRealTimers();
	});
});

// Ce qui ne répond jamais : une demande d'autorisation oubliée, un service de notifications injoignable, un serveur muet.
const jamais = () => new Promise<never>(() => {});
const signalements = (envois: { url: string; corps: unknown }[]) => envois.filter((e) => e.url === '/moi/notifications/echec').map((e) => ({ etape: (e.corps as { etape: string }).etape }));

describe('activerPush : chaque étape a un délai maximal et un résultat précis', () => {
	it('tout répond : actif, le téléphone est déclaré, rien n’est signalé', async () => {
		const { envois } = navigateur(false);
		expect(await activerPush('AQID')).toBe('actif');
		expect(envois).toMatchObject([{ url: '/moi/notifications/abonnement', methode: 'POST', corps: { endpoint: 'https://fcm.googleapis.com/fcm/send/neuf' } }]);
	});

	it('la demande d’autorisation ne répond pas : « sans-reponse » après 60 s, pas avant, et signalé au serveur', async () => {
		const { autorisation, envois } = navigateur(false);
		autorisation.requestPermission.mockImplementation(jamais);
		vi.useFakeTimers();
		let fini = false;
		const resultat = activerPush('AQID').then((r) => ((fini = true), r));
		await vi.advanceTimersByTimeAsync(59000);
		expect(fini).toBe(false);
		await vi.advanceTimersByTimeAsync(2000);
		expect(await resultat).toBe('sans-reponse');
		expect(signalements(envois)).toEqual([{ etape: 'autorisation-lente' }, { etape: 'autorisation' }]);
	});

	it('la demande ne s’affiche pas : après 5 s, la page est prévenue (marche à suivre), l’attente continue et une réponse tardive aboutit', async () => {
		const { autorisation, envois } = navigateur(false);
		let repondre: (p: NotificationPermission) => void = () => {};
		autorisation.requestPermission.mockImplementation(() => new Promise((r) => (repondre = r)));
		vi.useFakeTimers();
		const patienter = vi.fn();
		const resultat = activerPush('AQID', patienter);
		await vi.advanceTimersByTimeAsync(4000);
		expect(patienter).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2000);
		expect(patienter).toHaveBeenCalledOnce();
		expect(signalements(envois)).toEqual([{ etape: 'autorisation-lente' }]);
		repondre('granted');
		expect(await resultat).toBe('actif');
	});

	it('déjà autorisée sur ce téléphone : pas de nouvelle demande', async () => {
		const { autorisation } = navigateur(false);
		autorisation.permission = 'granted';
		autorisation.requestPermission.mockImplementation(jamais);
		vi.useFakeTimers();
		const patienter = vi.fn();
		const resultat = activerPush('AQID', patienter);
		await vi.advanceTimersByTimeAsync(10000);
		expect(await resultat).toBe('actif');
		expect(autorisation.requestPermission).not.toHaveBeenCalled();
		expect(patienter).not.toHaveBeenCalled();
	});

	it('une réponse avant 5 s : la page n’est pas prévenue, rien n’est signalé', async () => {
		const { envois } = navigateur(false);
		vi.useFakeTimers();
		const patienter = vi.fn();
		expect(await activerPush('AQID', patienter)).toBe('actif');
		await vi.advanceTimersByTimeAsync(10000);
		expect(patienter).not.toHaveBeenCalled();
		expect(signalements(envois)).toEqual([]);
	});

	it('une demande qui lève une erreur : pas d’attente annoncée après coup', async () => {
		const { autorisation, envois } = navigateur(false);
		autorisation.requestPermission.mockImplementation(() => {
			throw new TypeError('Illegal invocation');
		});
		vi.useFakeTimers();
		const patienter = vi.fn();
		await expect(activerPush('AQID', patienter)).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(10000);
		expect(patienter).not.toHaveBeenCalled();
		expect(signalements(envois)).toEqual([]);
	});

	it('un navigateur qui répond à l’ancienne (par rappel, sans promesse) : la réponse est lue', async () => {
		const { autorisation } = navigateur(false);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		autorisation.requestPermission.mockImplementation(((rappel: (p: NotificationPermission) => void) => (rappel('granted'), undefined)) as any);
		expect(await activerPush('AQID')).toBe('actif');
	});

	it('le signalement dit le navigateur et si l’appli est installée, rien sur la personne', async () => {
		const { autorisation, envois } = navigateur(false);
		autorisation.requestPermission.mockResolvedValue('default');
		vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({}) }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36', maxTouchPoints: 5 });
		vi.stubGlobal('window', { PushManager: class {}, Notification: class {}, matchMedia: () => ({ matches: true }) });
		await activerPush('AQID');
		expect(envois.filter((e) => e.url === '/moi/notifications/echec').map((e) => e.corps)).toEqual([{ etape: 'autorisation', navigateur: 'samsung', installee: true }]);
	});

	it('le navigateur, en grandes familles', () => {
		expect(navigateurDe('Mozilla/5.0 (Linux; Android 14) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36')).toBe('samsung');
		expect(navigateurDe('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36')).toBe('chrome');
		expect(navigateurDe('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('edge');
		expect(navigateurDe('Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0')).toBe('firefox');
		expect(navigateurDe('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1')).toBe('safari');
		expect(navigateurDe('Test')).toBe('autre');
	});

	it('la demande fermée sans choix : « sans-reponse » aussi', async () => {
		const { autorisation } = navigateur(false);
		autorisation.requestPermission.mockResolvedValue('default');
		expect(await activerPush('AQID')).toBe('sans-reponse');
	});

	it('refusée : « refuse », sans signalement (c’est le choix de l’agent)', async () => {
		const { autorisation, envois } = navigateur(false);
		autorisation.requestPermission.mockResolvedValue('denied');
		expect(await activerPush('AQID')).toBe('refuse');
		expect(envois).toEqual([]);
	});

	it('le service de notifications du téléphone ne répond pas : « service » après 15 s', async () => {
		const { pushManager, envois } = navigateur(false);
		pushManager.subscribe.mockImplementation(jamais);
		vi.useFakeTimers();
		const resultat = activerPush('AQID');
		await vi.advanceTimersByTimeAsync(16000);
		expect(await resultat).toBe('service');
		expect(signalements(envois)).toEqual([{ etape: 'service' }]);
	});

	it('le service de notifications refuse l’inscription : « service »', async () => {
		const { pushManager } = navigateur(false);
		pushManager.subscribe.mockRejectedValue(new DOMException('Registration failed - push service error', 'AbortError'));
		expect(await activerPush('AQID')).toBe('service');
	});

	it('le serveur ne répond pas : « serveur » après 10 s', async () => {
		const { fetch, envois } = navigateur(false);
		fetch.mockImplementationOnce(jamais);
		vi.useFakeTimers();
		const resultat = activerPush('AQID');
		await vi.advanceTimersByTimeAsync(11000);
		expect(await resultat).toBe('serveur');
		expect(signalements(envois)).toEqual([{ etape: 'serveur' }]);
	});

	it('le serveur refuse ou la connexion tombe : « serveur »', async () => {
		const { fetch } = navigateur(false);
		fetch.mockResolvedValueOnce(new Response('', { status: 500 }));
		expect(await activerPush('AQID')).toBe('serveur');
		fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		expect(await activerPush('AQID')).toBe('serveur');
	});

	it('le service worker ne répond pas : « service » (réessayable), signalé avec son étape', async () => {
		const { envois } = navigateur(false);
		vi.stubGlobal('navigator', { serviceWorker: { ready: jamais() }, userAgent: 'Test', maxTouchPoints: 0 });
		vi.useFakeTimers();
		const resultat = activerPush('AQID');
		await vi.advanceTimersByTimeAsync(5000);
		expect(await resultat).toBe('service');
		expect(signalements(envois)).toEqual([{ etape: 'service-worker' }]);
	});

	it('le signalement qui échoue ne change rien', async () => {
		const { autorisation, fetch } = navigateur(false);
		autorisation.requestPermission.mockResolvedValue('default');
		fetch.mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await activerPush('AQID')).toBe('sans-reponse');
	});
});
