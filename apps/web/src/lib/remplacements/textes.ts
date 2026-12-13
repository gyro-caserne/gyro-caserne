import type { EtatDemande, VueDemande, VueReduite } from '@gyro-caserne/socle';
import { pluriel } from '#lib/pluriel.ts';

// Les états, toujours écrits (jamais la couleur seule).
export const ETATS: Record<EtatDemande, { libelle: string; ton: 'ok' | 'info' | 'alerte' | 'danger' | 'neutre' }> = {
	attente: { libelle: 'En attente', ton: 'info' },
	a_valider: { libelle: 'À valider', ton: 'alerte' },
	conclue: { libelle: 'Conclu', ton: 'ok' },
	refusee: { libelle: 'Refusée', ton: 'danger' },
	annulee: { libelle: 'Annulée', ton: 'neutre' },
	expiree: { libelle: 'Expirée', ton: 'neutre' }
};

export const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);
const nom = (q: { prenom: string; nom: string } | null) => (q ? `${q.prenom} ${q.nom}`.trim() : '');

// Ce qu'est devenue une demande, pour un collègue qui l'avait reçue.
export function phraseIssue(r: VueReduite): string {
	if (r.issue === 'annulee' && r.demandeur) return `${nom(r.demandeur)} a annulé sa demande.`;
	if (r.issue === 'prise') return 'Un collègue a déjà pris ce remplacement.';
	if (r.issue === 'expiree') return 'Cette demande a expiré.';
	return 'Cette demande n’est plus ouverte.';
}

const AU_CHEF = {
	partir: { moi: 'Partir sans remplaçant', lui: 'part sans remplaçant', reste: ' Jusque-là, vous restez prévu.' },
	quitter: { moi: 'Quitter une manœuvre', lui: 'demande à quitter une manœuvre', reste: ' Jusque-là, vous restez convoqué.' },
	rejoindre: { moi: 'Rejoindre une manœuvre', lui: 'demande à rejoindre une manœuvre', reste: '' }
} as const;

// Le titre d'une demande, vu par l'agent.
export function titreDemande(v: VueDemande): string {
	if (v.auChef) return v.moi === 'demandeur' ? AU_CHEF[v.auChef].moi : `${nom(v.demandeur)} ${AU_CHEF[v.auChef].lui}`;
	if (v.genre === 'manoeuvre') return v.moi === 'demandeur' ? `Échange de manœuvre avec ${nom(v.cible)}` : `${nom(v.demandeur)} propose d’échanger une manœuvre`;
	if (v.genre === 'echange') return v.moi === 'demandeur' ? `Échange avec ${nom(v.cible)}` : `${nom(v.demandeur)} propose un échange`;
	// Partagée entre plusieurs collègues (décision 0055).
	if (v.moi === 'demandeur' && v.partage && v.partage.parties.length > 0) return v.partage.reste.length > 0 ? 'En partie pourvue' : 'Entièrement pourvue';
	if (v.moi === 'demandeur') return v.remplacant ? `Remplacé par ${nom(v.remplacant)}` : v.cible ? `Demandé à ${nom(v.cible)}` : v.choisis.length > 0 ? `Demandé à ${pluriel(v.choisis.length, 'collègue')}` : 'Ouverte à tous les disponibles';
	if (v.moi === 'remplacant') return `Je remplace ${nom(v.demandeur)}`;
	return v.remplacant ? `${nom(v.remplacant)} remplace ${nom(v.demandeur)}` : `${nom(v.demandeur)} cherche un remplaçant`;
}

// Ce qui reste à faire, dit en clair.
export function suite(v: VueDemande): string | null {
	if (v.auChef) return v.etat !== 'a_valider' ? null : v.moi === 'demandeur' ? `Un chef doit répondre.${AU_CHEF[v.auChef].reste}` : 'Le premier chef qui répond tranche.';
	if (v.etat === 'a_valider') return `Il manque ${v.manque.join(', ')} au remplaçant. Le chef de garde doit valider.`;
	if (v.court && v.manque.length > 0 && v.gestes.refuserApresCoup) return `Il manque ${v.manque.join(', ')} au remplaçant. Le chef de garde peut refuser jusqu’au début.`;
	if (v.etat === 'refusee' && v.moi === 'demandeur') return v.gestes.ouvrir ? 'Refusée. Vous pouvez l’ouvrir à tous les disponibles.' : 'Refusée.';
	if (v.etat === 'expiree') return 'Personne n’a été trouvé à temps. Le titulaire reste responsable.';
	return null;
}

export type Pas = { libelle: string; etat: 'fait' | 'en-cours' | 'a-venir' | 'arret' };

// La frise d'une demande : Envoyée → Acceptée par X → Validée par le chef (si une aptitude manque) → Conclue ;
// ou elle s'arrête : Refusée, Annulée, Expirée.
export function frise(v: VueDemande): Pas[] {
	// Une demande au chef : envoyée, puis la réponse du premier chef.
	if (v.auChef) {
		const fin = { annulee: 'Annulée', expiree: 'Expirée sans réponse', refusee: 'Refusée par le chef' } as Partial<Record<EtatDemande, string>>;
		// L'agent est revenu : avant le début (la demande est close), ou en cours (le passé reste un départ).
		if (v.motif === 'Revenu finalement') return [{ libelle: 'Envoyée', etat: 'fait' }, { libelle: 'Acceptée', etat: 'fait' }, { libelle: 'Revenu finalement', etat: 'fait' }];
		if (fin[v.etat]) return [{ libelle: 'Envoyée', etat: 'fait' }, { libelle: fin[v.etat]!, etat: 'arret' }];
		return v.etat === 'conclue' ? [{ libelle: 'Envoyée', etat: 'fait' }, { libelle: 'Acceptée', etat: 'fait' }] : [{ libelle: 'Envoyée', etat: 'fait' }, { libelle: 'En attente d’un chef', etat: 'en-cours' }, { libelle: 'Acceptée', etat: 'a-venir' }];
	}
	const qui = v.remplacant ?? v.cible;
	const pas: Pas[] = [{ libelle: v.genre === 'remplacement' ? 'Envoyée' : 'Proposée', etat: 'fait' }];
	// Partagée : les parties prises, puis le reste.
	const n = v.partage?.parties.length ?? 0;
	if (n > 0 && (v.etat === 'attente' || v.etat === 'conclue'))
		return [...pas, { libelle: n === 1 ? 'Une partie prise' : `${n} parties prises`, etat: 'fait' }, v.partage!.reste.length > 0 ? { libelle: 'Reste à pourvoir', etat: 'en-cours' } : { libelle: 'Tout est pris', etat: 'fait' }];
	const acceptee = v.remplacant !== null && !['attente', 'refusee'].includes(v.etat);
	// Refusée par le collègue visé : le demandeur peut encore l'ouvrir à tous, elle n'est pas finie.
	if (v.etat === 'refusee') {
		const par = qui ? `Refusée par ${nom(qui)}` : v.choisis.length > 0 ? 'Refusée par les collègues choisis' : 'Refusée';
		return [...pas, v.gestes.ouvrir ? { libelle: `${par}. Vous pouvez l’ouvrir à tous`, etat: 'en-cours' } : { libelle: par, etat: 'arret' }];
	}
	pas.push(acceptee ? { libelle: `Acceptée par ${nom(v.remplacant)}`, etat: 'fait' } : { libelle: qui && v.cible ? `En attente de ${nom(qui)}` : 'En attente d’un collègue', etat: v.etat === 'attente' ? 'en-cours' : 'a-venir' });
	// Un court refusé après coup : le motif dit par qui.
	if (v.etat === 'annulee' || v.etat === 'expiree') return [...pas.filter((p) => p.etat === 'fait'), { libelle: v.etat === 'expiree' ? 'Expirée' : v.court && v.motif ? v.motif : 'Annulée', etat: 'arret' }];
	if (!v.court && (v.etat === 'a_valider' || v.manque.length > 0)) pas.push({ libelle: v.etat === 'a_valider' ? 'À valider par le chef' : 'Validée par le chef', etat: v.etat === 'a_valider' ? 'en-cours' : v.etat === 'conclue' ? 'fait' : 'a-venir' });
	pas.push({ libelle: 'Conclue', etat: v.etat === 'conclue' ? 'fait' : 'a-venir' });
	return pas;
}

// Une heure de la barre d'une période : « 23 h », « 3 h 30 », « minuit ».
export function heureCourte(moment: string): string {
	const [h, m] = moment.slice(11, 16).split(':');
	if (h === '00' && m === '00') return 'minuit';
	return `${Number(h)} h${m === '00' ? '' : ` ${m}`}`;
}
// « de 3 h à 7 h » ; un autre jour que le début : « de 22 h à 6 h ».
export const dePartie = (p: { debut: string; fin: string }) => `de ${heureCourte(p.debut)} à ${heureCourte(p.fin)}`;

// L'entrée « Remplacements » (Moi, Planning) : ce qui attend l'agent, lu avec la cloche.
type Compte = { aRepondre: number; aValider: number };
// « 3 demandes à vous répondre, 1 à valider », sinon ce qu'on y fait.
export function sousRemplacements(c: Compte): string {
	const parts = [...(c.aRepondre > 0 ? [`${pluriel(c.aRepondre, 'demande')} à vous répondre`] : []), ...(c.aValider > 0 ? [`${c.aValider} à valider`] : [])];
	return parts.length > 0 ? parts.join(', ') : 'Demander, répondre, suivre';
}
// La pastille du bouton du Planning : « 4 à traiter », rien quand rien n'attend.
export const pastilleRemplacements = (c: Compte) => (c.aRepondre + c.aValider > 0 ? `${c.aRepondre + c.aValider} à traiter` : null);

// « Chloé Petit », « Chloé Petit et Bruno Martin », « Chloé Petit, Bruno Martin et Marc Roux ».
export const noms = (liste: { prenom: string; nom: string }[]) => {
	const n = liste.map(nom);
	return n.length > 1 ? `${n.slice(0, -1).join(', ')} et ${n.at(-1)}` : (n[0] ?? '');
};

// Le récapitulatif d'une demande à des collègues cochés, avant l'envoi. `quand` : ses périodes, dites en phrase.
// `court` : quelques heures, conclu dès l'acceptation (le chef peut refuser jusqu'au début).
// Un seul : la phrase d'un collègue précis.
export function phrasesChoisis(choisis: { prenom: string; nom: string; manque: string[] }[], quand: string, court = false): string[] {
	const sansAptitude = choisis.filter((c) => c.manque.length > 0);
	const chef = court ? 'est prévenu et peut refuser jusqu’au début' : 'devra valider';
	const [seul] = choisis;
	if (choisis.length === 1 && seul)
		return [`Vous demandez à ${nom(seul)} de vous remplacer ${quand}.`, `${seul.prenom} doit accepter.`, seul.manque.length > 0 ? `Il lui manque ${seul.manque.join(', ')}. Votre chef de garde ${chef}.` : 'Votre chef de garde sera informé quand il aura accepté.'];
	return [
		`Vous demandez à ${pluriel(choisis.length, 'collègue')} de vous remplacer ${quand}.`,
		`${noms(choisis)}. Le premier qui accepte vous remplace.`,
		sansAptitude.length > 0 ? `Il manque une de vos aptitudes contrôlées à ${noms(sansAptitude)}. Si l’un d’eux accepte, votre chef de garde ${chef}.` : 'Votre chef de garde sera informé dès qu’un collègue accepte.'
	];
}
