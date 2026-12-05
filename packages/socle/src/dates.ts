import { DonneeInvalide } from './erreurs.ts';

// Dates au format 'AAAA-MM-JJ' : la comparaison de textes suit l'ordre des dates. Début et fin sont inclus.
export function enCours(debut: string, fin: string | null, date: string): boolean {
	return debut <= date && (fin === null || date <= fin);
}

// Refuse tout ce qui n'est pas une vraie date AAAA-MM-JJ.
export function exigerDate(date: string): void {
	const jour = new Date(`${date}T00:00:00Z`);
	const valide = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(jour.getTime()) && jour.toISOString().slice(0, 10) === date;
	if (!valide) throw new DonneeInvalide(`Date invalide : ${date}`);
}

// Les jours (MM-JJ) fêtés à cette date : un anniversaire ou un engagement un 29 février se fête le 28 les années non bissextiles.
export function joursFetes(aujourdhui: string): string[] {
	exigerDate(aujourdhui);
	const jour = aujourdhui.slice(5);
	return jour === '02-28' && ajouterJours(aujourdhui, 1).endsWith('03-01') ? ['02-28', '02-29'] : [jour];
}

export function veille(date: string): string {
	return ajouterJours(date, -1);
}

// Appelée des centaines de fois par page (calendrier) : sans analyse de texte par Date.
export function ajouterJours(date: string, jours: number): string {
	const jour = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + jours));
	if (date.length !== 10 || Number.isNaN(jour.getTime())) throw new RangeError(`Date illisible : ${date}`);
	const mois = jour.getUTCMonth() + 1;
	const quantieme = jour.getUTCDate();
	return `${jour.getUTCFullYear()}-${mois < 10 ? '0' : ''}${mois}-${quantieme < 10 ? '0' : ''}${quantieme}`;
}

// Créer un format de date coûte cher au serveur (offre gratuite : 10 ms de calcul par requête) : chacun n'est créé qu'une fois.
const formats = new Map<string, Intl.DateTimeFormat>();
export function formatDeDate(options: Intl.DateTimeFormatOptions, langue = 'fr-FR'): Intl.DateTimeFormat {
	const cle = langue + JSON.stringify(options);
	let format = formats.get(cle);
	if (!format) {
		format = new Intl.DateTimeFormat(langue, options);
		formats.set(cle, format);
	}
	return format;
}

// L'heure de Paris d'un instant, « AAAA-MM-JJTHH:MM ».
export function heureDeParis(instant: Date): string {
	const p = Object.fromEntries(formatDeDate({ timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'fr-CA').formatToParts(instant).map((x) => [x.type, x.value]));
	return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// Une heure de Paris « AAAA-MM-JJTHH:MM » qui existe : la nuit du passage à l'heure d'été (fin mars), de 2 h à 2 h 59, non.
// Seules les heures de 2 h en mars sont vérifiées, par Intl : le reste ne coûte rien.
export function existeAParis(moment: string): boolean {
	if (moment.slice(5, 7) !== '03' || moment.slice(11, 13) !== '02') return true;
	const t = Date.parse(`${moment}:00Z`);
	// Paris est à UTC+1 ou UTC+2 : l'heure existe si l'un des deux décalages la redonne.
	return [1, 2].some((h) => heureDeParis(new Date(t - h * 3_600_000)) === moment.slice(0, 16));
}

// L'instant réel (millisecondes) d'une heure de Paris « AAAA-MM-JJTHH:MM ». Une heure vécue deux fois (fin octobre) : la seconde.
export function instantDeParis(moment: string): number {
	const voulu = Date.parse(`${moment.slice(0, 16)}:00Z`);
	let t = voulu - 3_600_000;
	for (let i = 0; i < 3; i++) {
		const vu = Date.parse(`${heureDeParis(new Date(t))}:00Z`);
		if (vu === voulu) break;
		t += voulu - vu;
	}
	return t;
}

// Date et heure de Paris, « AAAA-MM-JJTHH:MM » (secondes permises) ; rend la date seule.
export function exigerDateHeure(valeur: unknown, libelle: string): string {
	if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(valeur)) throw new DonneeInvalide(`${libelle} invalide`);
	const jour = valeur.slice(0, 10);
	exigerDate(jour);
	return jour;
}

// Un événement sans heure de fin dure 3 h ; une manœuvre a la sienne. « AAAA-MM-JJTHH:MM », heure de Paris.
export const DUREE_EVENEMENT_HEURES = 3;

export const finEvenement = (debut: string, fin: string | null = null) => fin?.slice(0, 16) ?? new Date(new Date(`${debut.slice(0, 16)}:00Z`).getTime() + DUREE_EVENEMENT_HEURES * 3_600_000).toISOString().slice(0, 16);

// À venir avant son début, en cours jusqu'à sa fin. On ne répond plus dès le début (repondreEvenement).
export function momentEvenement(debut: string, maintenant: string, fin: string | null = null): 'avenir' | 'enCours' | 'passe' {
	const m = maintenant.slice(0, 16);
	if (debut.slice(0, 16) > m) return 'avenir';
	return finEvenement(debut, fin) > m ? 'enCours' : 'passe';
}

// Le plus ancien début d'un événement encore en cours ou à venir : `debut > debutMinimum`.
export const debutMinimumEvenement = (maintenant: string) => new Date(new Date(`${maintenant.slice(0, 16)}:00Z`).getTime() - DUREE_EVENEMENT_HEURES * 3_600_000).toISOString().slice(0, 16);

// L'heure de Paris (« AAAA-MM-JJTHH:MM ») tombe entre 22 h et 7 h : la cloche suffit, le téléphone ne sonne pas.
export const estLaNuit = (maintenant: string) => maintenant.slice(11, 16) >= '22:00' || maintenant.slice(11, 16) < '07:00';
