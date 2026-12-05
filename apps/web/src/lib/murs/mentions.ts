import { morceaux, type IdMention } from '@gyro-caserne/socle/mentions';

// La saisie des mentions (@) : le texte montre « @Julie Martin », les mentions choisies sont envoyées à part (champ « mentions »),
// le serveur les écrit par identifiant (décision 0056).

export type Mentionnable = { id: number; prenom: string; nom: string };
export type Choisie = { id: IdMention; nom: string };
export type Suggestion = Choisie & { sous?: string };

const MAX = 6;
const simple = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Le « @… » tapé juste avant le curseur, un ou deux mots ; null sinon. Pas au milieu d'un mot (une adresse e-mail).
export function rechercheEnCours(texte: string, curseur: number): { debut: number; mots: string } | null {
	const m = /(^|[\s(«"'])@([^\s@]{0,30}(?: [^\s@]{0,30})?)$/u.exec(texte.slice(0, curseur));
	return m ? { debut: m.index + m[1]!.length, mots: m[2]! } : null;
}

// Les personnes dont chaque mot cherché commence un mot du prénom ou du nom (sans accent ni majuscule), dans l'ordre reçu ;
// @tous d'abord pour qui y a droit. 6 au plus.
export function suggestions(personnes: Mentionnable[], tous: boolean, recherche: string): Suggestion[] {
	const mots = simple(recherche).split(' ').filter(Boolean);
	const trouvees: Suggestion[] = [];
	if (tous && (mots.length === 0 || (mots.length === 1 && 'tous'.startsWith(mots[0]!)))) trouvees.push({ id: 'tous', nom: 'tous', sous: 'Tout le mur' });
	for (const p of personnes) {
		if (trouvees.length >= MAX) break;
		const siens = simple(`${p.prenom} ${p.nom}`).split(/[\s-]+/);
		if (mots.every((m) => siens.some((x) => x.startsWith(m)))) trouvees.push({ id: p.id, nom: `${p.prenom} ${p.nom}`.trim() });
	}
	return trouvees;
}

// La recherche (de `debut` au curseur) remplacée par « @Prénom Nom » et une espace, sauf s'il y en a déjà une ; le curseur après.
export function inserer(texte: string, debut: number, curseur: number, nom: string): { texte: string; curseur: number } {
	const apres = texte.slice(curseur);
	const espace = /^\s/.test(apres) ? '' : ' ';
	const avant = `${texte.slice(0, debut)}@${nom}${espace}`;
	return { texte: `${avant}${apres}`, curseur: avant.length + (espace ? 0 : 1) };
}

// Les mentions choisies encore écrites dans le texte, une fois chacune.
export function mentionsGardees(texte: string, choisies: Choisie[]): Choisie[] {
	const gardees: Choisie[] = [];
	for (const c of choisies) if (texte.includes(`@${c.nom}`) && !gardees.some((g) => g.id === c.id)) gardees.push(c);
	return gardees;
}

// Un texte enregistré, à modifier : ses mentions écrites « @Julie Martin », et la liste des mentions.
export function pourSaisie(texte: string): { texte: string; choisies: Choisie[] } {
	const choisies: Choisie[] = [];
	let simpleTexte = '';
	for (const m of morceaux(texte)) {
		if ('mention' in m) {
			simpleTexte += `@${m.mention}`;
			if (!choisies.some((c) => c.id === m.id)) choisies.push({ id: m.id, nom: m.mention });
		} else simpleTexte += m.texte;
	}
	return { texte: simpleTexte, choisies };
}
