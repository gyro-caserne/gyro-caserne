// Les mentions (@) d'une publication ou d'un commentaire (décision 0056) : enregistrées dans le texte par identifiant,
// « @[Julie Martin](12) », ou « @[tous](tous) » pour tout le mur ; montrées « @Julie Martin ». Le libellé est réécrit
// à l'enregistrement avec le vrai nom : un envoi fabriqué ne fait rien dire à une mention.

const MOTIF = /@\[([^\]\n]{1,80})\]\((\d{1,9}|tous)\)/g;
// Une mention coupée par un extrait de la base (ses premiers caractères seulement), en fin de texte.
const COUPEE = /@\[[^\]\n]*(\]\([^)\n]*)?$/;

export type IdMention = number | 'tous';
export type Morceau = { texte: string } | { mention: string; id: IdMention };

const idDe = (brut: string): IdMention => (brut === 'tous' ? 'tous' : Number(brut));

// Le texte en morceaux, pour l'afficher : du texte, et des mentions. Rien d'autre n'est interprété.
export function morceaux(texte: string): Morceau[] {
	const liste: Morceau[] = [];
	let depuis = 0;
	for (const m of texte.matchAll(MOTIF)) {
		if (m.index > depuis) liste.push({ texte: texte.slice(depuis, m.index) });
		liste.push({ mention: m[1]!, id: idDe(m[2]!) });
		depuis = m.index + m[0].length;
	}
	if (depuis < texte.length || liste.length === 0) liste.push({ texte: texte.slice(depuis) });
	return liste;
}

// Les personnes mentionnées (une fois chacune) et @tous.
export function mentionsDe(texte: string): { ids: number[]; tous: boolean } {
	const ids = new Set<number>();
	let tous = false;
	for (const m of texte.matchAll(MOTIF)) {
		const id = idDe(m[2]!);
		if (id === 'tous') tous = true;
		else ids.add(id);
	}
	return { ids: [...ids], tous };
}

// Chaque mention remplacée par ce que rend `f`.
export const reecrireMentions = (texte: string, f: (nom: string, id: IdMention) => string) => texte.replace(MOTIF, (_, nom: string, id: string) => f(nom, idDe(id)));

// « @Julie Martin » : pour les notifications, les extraits et les citations.
export const texteSimple = (texte: string) => texte.replace(MOTIF, (_, nom: string) => `@${nom}`).replace(COUPEE, '').trimEnd();

// Le libellé d'une mention : sans crochet ni retour à la ligne, 80 caractères au plus.
export const libelleMention = (nom: string) => nom.replace(/[\]\n\r]/g, ' ').trim().slice(0, 80);

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Le texte saisi, où les mentions choisies dans les suggestions s'écrivent « @Prénom Nom », en texte à enregistrer.
// Le nom le plus long d'abord (« @Julie Martin » avant « @Julie Mar ») ; suivi d'une lettre, d'un chiffre, d'un trait d'union ou
// d'une apostrophe, ce n'est pas lui (« @Julie Martin-Durand »). Homonymes : chaque « @Julie Martin », dans l'ordre du texte,
// prend l'identifiant suivant parmi les choix de ce nom, dans l'ordre où ils ont été faits ; le dernier sert ensuite.
export function encoderMentions(texte: string, choisies: { id: IdMention; nom: string }[]): string {
	const parNom = new Map<string, IdMention[]>();
	for (const c of choisies) {
		const nom = libelleMention(c.nom);
		if (nom) parNom.set(nom, [...(parNom.get(nom) ?? []), c.id]);
	}
	let resultat = texte;
	for (const [nom, ids] of [...parNom].sort((a, b) => b[0].length - a[0].length)) {
		const motif = new RegExp(`(^|[^\\p{L}\\p{N}_\\[])@${echapper(nom)}(?![\\p{L}\\p{N}_\\]'’-])`, 'gu');
		let rang = 0;
		resultat = resultat.replace(motif, (_, avant: string) => `${avant}@[${nom}](${ids[Math.min(rang++, ids.length - 1)]})`);
	}
	return resultat;
}
