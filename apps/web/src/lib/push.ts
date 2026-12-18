// L'abonnement de cet appareil aux notifications (dans le navigateur).

import { estInstallee, estIOS } from './installation.ts';

export type EtatPush = 'indisponible' | 'ios-a-installer' | 'refuse' | 'inactif' | 'actif';
// Une activation qui n'aboutit pas : l'autorisation sans réponse, le service de notifications du téléphone, ou notre serveur.
export type EchecActivation = 'sans-reponse' | 'service' | 'serveur';

const ADRESSE = '/moi/notifications/abonnement';
const ATTENTE_MAX = 4000;
// Le temps de répondre à la demande d'autorisation, puis celui du service de notifications et de notre serveur.
const DELAI_AUTORISATION = 60000;
// Sans réponse au bout de quelques secondes, la demande n'est sans doute pas affichée : la page dit quoi faire, sans cesser d'attendre.
const PATIENCE = 5000;
const DELAI_SERVICE = 15000;
const DELAI_SERVEUR = 10000;

function octets(base64url: string): Uint8Array<ArrayBuffer> {
	const brut = atob((base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
	const o = new Uint8Array(new ArrayBuffer(brut.length));
	for (let i = 0; i < brut.length; i++) o[i] = brut.charCodeAt(i);
	return o;
}
const enBase64url = (tampon: ArrayBuffer | null | undefined) =>
	tampon ? btoa(String.fromCharCode(...new Uint8Array(tampon))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';


// La réponse, ou `undefined` si elle n'arrive pas à temps.
async function auPlus<T>(promesse: Promise<T>, ms: number): Promise<T | undefined> {
	let minuteur: ReturnType<typeof setTimeout> | undefined;
	const delai = new Promise<undefined>((r) => (minuteur = setTimeout(() => r(undefined), ms)));
	try {
		return await Promise.race([promesse, delai]);
	} finally {
		clearTimeout(minuteur);
	}
}

// Le service worker de l'appli ; nul s'il ne répond pas (navigation privée, enregistrement refusé).
const inscription = async () => (await auPlus(navigator.serviceWorker.ready, ATTENTE_MAX)) ?? null;

const envoyer = (methode: 'POST' | 'DELETE', corps: object) => fetch(ADRESSE, { method: methode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });
const declarer = (abonnement: PushSubscription) => envoyer('POST', { ...abonnement.toJSON(), appareil: navigator.userAgent.slice(0, 80) });

// L'état de cet appareil. Abonné, il est redéclaré au serveur (rattaché à l'agent connecté, recréé s'il avait été retiré),
// et réabonné si la clé du centre a changé.
export async function etatPush(clePublique: string): Promise<EtatPush> {
	if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return estIOS(navigator) && !installee() ? 'ios-a-installer' : 'indisponible';
	if (Notification.permission === 'denied') return 'refuse';
	const sw = await inscription();
	if (!sw) return 'indisponible';
	let abonnement = await sw.pushManager.getSubscription();
	if (!abonnement) return 'inactif';
	if (enBase64url(abonnement.options.applicationServerKey) !== clePublique) {
		await abonnement.unsubscribe();
		abonnement = await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(clePublique) });
	}
	return (await declarer(abonnement)).ok ? 'actif' : 'inactif';
}

export type Navigateur = 'samsung' | 'edge' | 'chrome' | 'firefox' | 'safari' | 'autre';
// La grande famille du navigateur, seulement (Samsung Internet et Edge se disent aussi Chrome).
export function navigateurDe(ua: string): Navigateur {
	if (/SamsungBrowser/.test(ua)) return 'samsung';
	if (/Edg(A|iOS)?\//.test(ua)) return 'edge';
	if (/Firefox|FxiOS/.test(ua)) return 'firefox';
	if (/Chrome|CriOS/.test(ua)) return 'chrome';
	if (/Safari/.test(ua)) return 'safari';
	return 'autre';
}
const installee = () => estInstallee(window.matchMedia('(display-mode: standalone)').matches, navigator as { standalone?: boolean });

// Une ligne au journal du serveur : l'étape, le navigateur et si l'appli est installée, pour voir venir un téléphone qui n'y arrive pas.
function signaler<T>(etape: 'autorisation-lente' | 'autorisation' | 'service-worker' | 'service' | 'serveur', resultat: T): T {
	const corps = { etape, navigateur: navigateurDe(navigator.userAgent), installee: installee() };
	fetch('/moi/notifications/echec', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) }).catch(() => {});
	return resultat;
}

// La demande d'autorisation : certains navigateurs répondent encore par un rappel, sans promesse.
const demanderAutorisation = () =>
	new Promise<NotificationPermission>((repondre) => {
		Notification.requestPermission(repondre)?.then(repondre, () => repondre('default'));
	});

// Chaque étape a son délai maximal : l'activation finit toujours, avec ce qui a manqué. `patienter` : appelé si la demande
// d'autorisation tarde, pour que la page dise quoi faire pendant qu'on attend encore.
export async function activerPush(clePublique: string, patienter?: () => void): Promise<EtatPush | EchecActivation> {
	const dejaAutorisee = Notification.permission === 'granted';
	const lente = dejaAutorisee ? undefined : setTimeout(() => (patienter?.(), signaler('autorisation-lente', null)), PATIENCE);
	let autorisation: NotificationPermission | undefined = 'granted';
	try {
		if (!dejaAutorisee) autorisation = await auPlus(demanderAutorisation(), DELAI_AUTORISATION);
	} finally {
		clearTimeout(lente);
	}
	if (autorisation === 'denied') return 'refuse';
	// Sans réponse, ou demande fermée sans choix.
	if (autorisation !== 'granted') return signaler('autorisation', 'sans-reponse');
	const sw = await inscription();
	// Le service worker de l'appli, lent au démarrage d'un téléphone : on peut réessayer.
	if (!sw) return signaler('service-worker', 'service');
	const inscrire = async () => (await sw.pushManager.getSubscription()) ?? (await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(clePublique) }));
	const abonnement = await auPlus(inscrire().catch(() => undefined), DELAI_SERVICE);
	if (!abonnement) return signaler('service', 'service');
	const enregistre = await auPlus(declarer(abonnement).then((r) => r.ok, () => false), DELAI_SERVEUR);
	return enregistre ? 'actif' : signaler('serveur', 'serveur');
}

export async function desactiverPush(): Promise<EtatPush> {
	await oublierCetAppareil();
	return 'inactif';
}

// Désabonne cet appareil, côté serveur et navigateur : à la désactivation, et avant la déconnexion (un appareil partagé
// ne doit plus recevoir les notifications de l'agent parti). Ne bloque jamais plus de quelques secondes.
export async function oublierCetAppareil(): Promise<void> {
	if (!('serviceWorker' in navigator)) return;
	const sw = await inscription();
	const abonnement = await sw?.pushManager.getSubscription();
	if (!abonnement) return;
	await envoyer('DELETE', { endpoint: abonnement.endpoint }).catch(() => {});
	await abonnement.unsubscribe();
}
