import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import {
	aimer,
	commentaire,
	commenter,
	DonneeInvalide,
	fermerCommentaires,
	notifierCommentaire,
	prendreConnaissance,
	publication,
	repondreEvenement,
	supprimerCommentaire,
	TAILLE_PHOTO_MAX,
	voter,
	type Acteur
} from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { enArrierePlan } from './notifier.ts';
import { echecMur, envoiTropLourd, exigerActeur, texteMentionne, type Reponse, type Valeurs } from './formulaire-mur.ts';

// Sans mur (depuis l'accueil), toute publication que le socle permet de viser.
type Requete = { locals: App.Locals; params: { mur?: string; id?: string }; request: Request };

// Un identifiant envoyé par un formulaire ; null s'il n'en est pas un.
const entier = (f: FormData, cle: string) => {
	const brut = f.get(cle);
	return typeof brut === 'string' && /^\d+$/.test(brut) ? Number(brut) : null;
};
const texte = (f: FormData, cle: string) => {
	const v = f.get(cle);
	return typeof v === 'string' ? v : '';
};

// Une publication visée depuis la page d'un mur doit être de ce mur (depuis sa page, être elle) ; sinon, elle n'existe pas ici.
export async function surPublication(
	{ locals, params, request }: Requete,
	faire: (acteur: Acteur, id: number, f: FormData) => Promise<string | { succes: string; id: number }>,
	valeurs?: (f: FormData) => Valeurs
) {
	const acteur = exigerActeur(locals);
	const f = await request.formData();
	const id = entier(f, 'id');
	if (id === null) return fail<Reponse>(400, { cible: 'publication', message: 'Cette publication n’existe plus.' });
	const cible = `publication:${id}`;
	// Depuis la page d'une publication : seulement celle de l'adresse.
	if (params.id !== undefined && params.id !== String(id)) return fail<Reponse>(404, { cible, message: 'Cette publication n’existe plus.' });
	const [ligne] = await locals.base.select({ mur: publication.mur }).from(publication).where(eq(publication.id, id));
	if (!ligne || (params.mur !== undefined && ligne.mur !== params.mur)) return fail<Reponse>(404, { cible, message: 'Cette publication n’existe plus.' });
	try {
		const fait = await faire(acteur, id, f);
		return (typeof fait === 'string' ? { cible, succes: fait } : { cible, ...fait }) satisfies Reponse;
	} catch (erreur) {
		return echecMur(erreur, cible, valeurs?.(f));
	}
}

const LIBELLES = { present: 'présent', absent: 'absent', incertain: 'incertain' } as Record<string, string>;

// Les gestes sur une publication, depuis son mur ou sa page.
export const gestes = {
	// Avec 2 photos au plus, réduites dans le navigateur ; un envoi trop lourd est refusé avant d'être lu.
	commenter: (r: Requete) => {
		exigerActeur(r.locals);
		if (envoiTropLourd(r.request)) return fail<Reponse>(413, { cible: `publication:${r.params.id ?? ''}`, message: 'Envoi trop lourd, 2 photos de 200 Ko au plus.' });
		return surPublication(
			r,
			async (acteur, id, f) => {
				const fichiers = f.getAll('photos').filter((v): v is File => typeof v !== 'string' && v.size > 0);
				// Une photo envoyée sans réduction (sans JavaScript) est refusée avant d'être copiée pour le socle.
				if (fichiers.some((p) => p.size > TAILLE_PHOTO_MAX)) throw new DonneeInvalide('Photo trop lourde (200 Ko au plus)');
				const photos = await Promise.all(fichiers.map(async (p) => ({ type: p.type, donnees: new Uint8Array(await p.arrayBuffer()) })));
				const nouveau = await commenter(r.locals.base, acteur, id, texteMentionne(f), maintenantParis(), { basePhotos: r.locals.basePhotos, photos });
				enArrierePlan(r.locals, () => notifierCommentaire(r.locals.base, nouveau, maintenantParis()));
				return { succes: 'Commentaire publié.', id: nouveau };
			},
			(f) => ({ texte: texte(f, 'texte') })
		);
	},
	supprimerCommentaire: (r: Requete) =>
		surPublication(r, async (acteur, id, f) => {
			const idCommentaire = entier(f, 'commentaire');
			const [ligne] = idCommentaire === null ? [] : await r.locals.base.select({ publicationId: commentaire.publicationId }).from(commentaire).where(eq(commentaire.id, idCommentaire));
			if (ligne?.publicationId !== id) throw new DonneeInvalide('Commentaire inconnu');
			await supprimerCommentaire(r.locals.base, acteur, idCommentaire!, maintenantParis(), r.locals.basePhotos);
			return 'Commentaire supprimé.';
		}),
	aimer: (r: Requete) =>
		surPublication(r, async (acteur, id, f) => {
			const oui = f.get('oui') === '1';
			await aimer(r.locals.base, acteur, id, oui, maintenantParis().slice(0, 10));
			return oui ? 'Vous aimez cette publication.' : 'J’aime retiré.';
		}),
	repondre: (r: Requete) =>
		surPublication(r, async (acteur, id, f) => {
			const reponse = texte(f, 'reponse');
			// Le socle refuse une réponse inconnue.
			await repondreEvenement(r.locals.base, acteur, id, reponse as 'present', maintenantParis());
			return `Réponse enregistrée : ${LIBELLES[reponse]}.`;
		}),
	voter: (r: Requete) =>
		surPublication(r, async (acteur, id, f) => {
			// Une case cochée par réponse choisie (un seul bouton pour un sondage à une réponse) ; un rang illisible est refusé.
			const rangs = f.getAll('reponse').map((v) => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : -1));
			try {
				await voter(r.locals.base, acteur, id, rangs, maintenantParis());
			} catch (erreur) {
				// « « Rien pour moi » se choisit seul » : la phrase, avec son point.
				if (erreur instanceof DonneeInvalide && erreur.message.endsWith('se choisit seul')) throw new DonneeInvalide(`${erreur.message}.`);
				throw erreur;
			}
			return 'Vote enregistré.';
		}),
	prendreConnaissance: (r: Requete) =>
		surPublication(r, async (acteur, id) => {
			await prendreConnaissance(r.locals.base, acteur, id, maintenantParis());
			return 'Prise de connaissance enregistrée.';
		}),
	fermerCommentaires: (r: Requete) =>
		surPublication(r, async (acteur, id, f) => {
			const oui = f.get('oui') === '1';
			await fermerCommentaires(r.locals.base, acteur, id, oui, maintenantParis());
			return oui ? 'Commentaires fermés.' : 'Commentaires rouverts.';
		})
};
