import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { apercuPdf, effacerVieillesPublications, epingler, fermerCommentaires, lireMur, lirePublication, modifierPublication, pdfDePublication, photo, publier, remplissagePhotos, supprimerPublication, textePublication } from '../src/actions/publications.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { affectationEquipe, attribution, commentaire, comite, equipe, jaime, journal, manoeuvre, notification, pdfPublication, personne, photoPublication, priseConnaissance, profil, publication, reponseEvenement, responsabilite, visiteMur, voteSondage } from '../src/schema.ts';
import { enTexte, fichierLu, octetsDe, pdf as pdfOctets, photo as photoOctets } from '../src/schema-photos.ts';
import { lireOctets, TAILLE_PDF_MAX } from '../src/commun.ts';
import { baseDeTest } from './base-de-test.ts';

const maintenant = '2026-10-28T14:30';
const aujourdhui = '2026-10-28';
const superAdmin: Acteur = { type: 'super', email: 'admin@exemple.fr' };
const acteur = (id: number): Acteur => ({ type: 'personne', id });
const dates = { ouverture: maintenant, cloture: '2026-11-04T14:30' };

const jpeg = (taille = 1000) => {
	const octets = new Uint8Array(taille);
	octets.set([0xff, 0xd8, 0xff, 0xe0]);
	return { type: 'image/jpeg', donnees: octets };
};
const webp = () => {
	const octets = new Uint8Array(100);
	octets.set([...'RIFF'].map((c) => c.charCodeAt(0)));
	octets.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
	return { type: 'image/webp', donnees: octets };
};
const png = () => {
	const octets = new Uint8Array(100);
	octets.set([0x89, 0x50, 0x4e, 0x47]);
	return { type: 'image/png', donnees: octets };
};

async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const profils = await base.select().from(profil);
	const responsabilites = await base.select().from(responsabilite);
	const role = (nom: string) => responsabilites.find((r) => r.nom === nom)!.id;
	const [amicale] = await base.select().from(comite).where(eq(comite.nom, 'Amicale'));
	const equipes = await base.select().from(equipe).orderBy(equipe.ordreRotation);
	const nouvelle = async (prenom: string) => {
		const [p] = await base
			.insert(personne)
			.values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: profils.find((x) => x.typePersonne === 'agent')!.id, statut: 'operationnel' })
			.returning();
		return p!.id;
	};
	const nommer = async (personneId: number, nom: string, perimetre: { type: 'centre' | 'equipe' | 'comite'; id?: number }) => {
		await base.insert(attribution).values({ personneId, responsabiliteId: role(nom), perimetreType: perimetre.type, perimetreId: perimetre.id ?? null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	};
	const affecter = async (personneId: number, equipeId: number) => {
		await base.insert(affectationEquipe).values({ personneId, equipeId, debut: '2026-01-01' });
	};
	const chef = await nouvelle('Chef');
	await nommer(chef, 'Chef de centre', { type: 'centre' });
	const agent = await nouvelle('Agent');
	const autre = await nouvelle('Autre');
	return { base, nouvelle, nommer, affecter, chef, agent, autre, amicale: amicale!, e1: equipes[0]!, e2: equipes[1]! };
}

const message = (texte = 'Bonjour') => ({ type: 'message' as const, texte });

describe('publier', () => {
	it('enregistre les octets dans la base des photos, puis la publication et ses références en un seul batch, journal sans le texte', async () => {
		const { base, agent } = await jeu();
		const avant = base.requetes;
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message('Texte secret'), photos: [jpeg(), webp()] }, maintenant);
		// mursDe (1) + octets (1) + écriture (1).
		expect(base.requetes - avant).toBe(3);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne).toMatchObject({ mur: 'vie', auteur: `personne:${agent}`, type: 'message', texte: 'Texte secret', creeLe: maintenant, epinglee: 0 });
		const photos = await base.select().from(photoPublication).where(eq(photoPublication.publicationId, id));
		expect(photos.map((p) => [p.ordre, p.type])).toEqual([
			[0, 'image/jpeg'],
			[1, 'image/webp']
		]);
		const octets = await base.photos.select().from(photoOctets).orderBy(photoOctets.id);
		expect(photos.map((p) => p.photoId)).toEqual(octets.map((o) => o.id));
		// Place prise en base : le texte base64, un tiers de plus.
		expect(octets.map((o) => [o.type, o.taille, o.creeLe])).toEqual([
			['image/jpeg', 1336, maintenant],
			['image/webp', 136, maintenant]
		]);
		expect((await lireOctets(base.photos, octets[0]!.id)).donnees).toEqual(jpeg().donnees);
		const [entree] = await base.select().from(journal).where(eq(journal.action, 'publier'));
		expect(entree).toMatchObject({ acteur: `personne:${agent}`, cibleType: 'publication', cibleId: id });
		expect(entree!.details).not.toContain('Texte secret');
	});

	it('texte de 1 à 4 000 caractères', async () => {
		const { base, agent } = await jeu();
		await expect(publier(base, base.photos, acteur(agent), 'vie', message('   '), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(agent), 'vie', message('a'.repeat(4001)), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(agent), 'vie', message('a'.repeat(4000)), maintenant)).resolves.toBeGreaterThan(0);
	});

	it('type inconnu refusé', async () => {
		const { base, agent } = await jeu();
		await expect(publier(base, base.photos, acteur(agent), 'vie', { type: 'autre' as never, texte: 'x' }, maintenant)).rejects.toThrow(DonneeInvalide);
	});

	it('refusé sans droit de publier (agent dans « Le centre ») ou sur un mur non lisible', async () => {
		const { base, agent, e1 } = await jeu();
		await expect(publier(base, base.photos, acteur(agent), 'centre', message(), maintenant)).rejects.toThrow(RefusDroit);
		await expect(publier(base, base.photos, acteur(agent), `equipe:${e1.id}`, message(), maintenant)).rejects.toThrow(RefusDroit);
	});

	it('annonce avec prise de connaissance : modérateurs seulement, annonce seulement', async () => {
		const { base, agent, chef } = await jeu();
		const annonce = { type: 'annonce' as const, texte: 'Lire', priseDeConnaissance: true };
		await expect(publier(base, base.photos, acteur(agent), 'vie', annonce, maintenant)).rejects.toThrow(RefusDroit);
		await expect(publier(base, base.photos, acteur(agent), 'vie', { type: 'annonce', texte: 'Lire' }, maintenant)).resolves.toBeGreaterThan(0);
		const id = await publier(base, base.photos, acteur(chef), 'vie', annonce, maintenant);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne!.priseDeConnaissance).toBe(1);
		await expect(publier(base, base.photos, acteur(chef), 'vie', { ...message(), priseDeConnaissance: true }, maintenant)).rejects.toThrow(DonneeInvalide);
	});

	it('sondage : question de 1 à 200, 2 à 10 réponses de 1 à 100', async () => {
		const { base, agent } = await jeu();
		const avec = (question: string, reponses: string[]) => publier(base, base.photos, acteur(agent), 'vie', { ...message(), sondage: { question, reponses, ...dates } }, maintenant);
		await expect(avec('', ['Oui', 'Non'])).rejects.toThrow(DonneeInvalide);
		await expect(avec('q'.repeat(201), ['Oui', 'Non'])).rejects.toThrow('Question trop longue');
		await expect(avec('Pizza ?', ['Oui'])).rejects.toThrow(DonneeInvalide);
		await expect(avec('Pizza ?', '1234567891'.split('').map((c, i) => `${c}${i}`))).resolves.toBeGreaterThan(0);
		await expect(avec('Pizza ?', '12345678912'.split('').map((c, i) => `${c}${i}`))).rejects.toThrow('De 2 à 10 réponses');
		await expect(avec('Pizza ?', ['Oui', ' '])).rejects.toThrow(DonneeInvalide);
		await expect(avec('Pizza ?', ['Oui', 'r'.repeat(101)])).rejects.toThrow('Réponse trop longue');
		await expect(publier(base, base.photos, acteur(agent), 'vie', message('t'.repeat(4001)), maintenant)).rejects.toThrow('Texte trop long');
		const id = await avec(' Pizza ? ', ['Oui', 'Non']);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne).toMatchObject({ sondageQuestion: 'Pizza ?', sondageReponses: '["Oui","Non"]', sondageOuverture: dates.ouverture, sondageCloture: dates.cloture, sondagePlusieurs: 0, sondageSeul: null });
	});

	it('sondage à plusieurs réponses : choisi à la publication, lu avec les votes de chacun et le nombre de votants', async () => {
		const { base, agent, autre, chef } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), sondage: { question: 'Quelles dates ?', reponses: ['Lundi', 'Mardi', 'Jeudi'], plusieurs: true, ...dates } }, maintenant);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne).toMatchObject({ sondagePlusieurs: 1, sondageSeul: null, sondageNominatif: 0 });
		await base.insert(voteSondage).values([
			{ publicationId: id, personneId: autre, reponse: 0 },
			{ publicationId: id, personneId: autre, reponse: 2 },
			{ publicationId: id, personneId: chef, reponse: 2 }
		]);
		const sondage = async (qui: number) => (await lireMur(base, acteur(qui), 'vie', {}, maintenant)).publications[0]!.sondage!;
		expect(await sondage(autre)).toMatchObject({ plusieurs: true, seul: null, resultats: [1, 0, 2], votes: [0, 2], votants: 2 });
		expect(await sondage(chef)).toMatchObject({ votes: [2], votants: 2 });
		expect(await sondage(agent)).toMatchObject({ votes: [], resultats: [1, 0, 2], nominatif: false });
		// Nominatif, si l'auteur le choisit.
		const nominatif = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), sondage: { question: 'Qui vient ?', reponses: ['Oui', 'Non'], nominatif: true, ...dates } }, maintenant);
		expect((await base.select().from(publication).where(eq(publication.id, nominatif)))[0]).toMatchObject({ sondageNominatif: 1 });
	});

	it('sondage : dates obligatoires, clôture après l’ouverture, à venir, dans l’année et avant l’événement', async () => {
		const { base, agent } = await jeu();
		const question = { question: 'Pizza ?', reponses: ['Oui', 'Non'] };
		const avec = (sondage: object, plus: object = message()) => publier(base, base.photos, acteur(agent), 'vie', { ...plus, sondage: { ...question, ...sondage } } as never, maintenant);
		await expect(avec({})).rejects.toThrow('Dates du sondage manquantes');
		await expect(avec({ ouverture: maintenant })).rejects.toThrow('Dates du sondage manquantes');
		await expect(avec({ cloture: '2026-11-04T14:30' })).rejects.toThrow('Dates du sondage manquantes');
		await expect(avec({ ouverture: maintenant, cloture: maintenant })).rejects.toThrow('Clôture avant l’ouverture');
		await expect(avec({ ouverture: maintenant, cloture: '2026-10-27T10:00' })).rejects.toThrow('Clôture avant l’ouverture');
		await expect(avec({ ouverture: maintenant, cloture: '2027-10-28T14:31' })).rejects.toThrow('Clôture dans plus d’un an');
		await expect(avec({ ouverture: maintenant, cloture: 'demain' })).rejects.toThrow(DonneeInvalide);
		await expect(avec({ ouverture: '2026-10-20T10:00', cloture: '2026-10-28T14:29' })).rejects.toThrow('Clôture déjà passée');
		await expect(avec({ ouverture: '2026-10-20T10:00', cloture: maintenant })).rejects.toThrow('Clôture déjà passée');
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), sondage: { ...question, ouverture: '2026-10-20T10:00', cloture: maintenant } }, `${maintenant}:59`)).rejects.toThrow('Clôture déjà passée');
		await expect(avec({ ouverture: '2026-10-20T10:00', cloture: '2026-10-28T14:31' })).resolves.toBeGreaterThan(0);
		await expect(avec({ ouverture: maintenant, cloture: '2027-10-28T14:30' })).resolves.toBeGreaterThan(0);
		const evenement = { type: 'evenement' as const, texte: 'Manœuvre', evenement: { debut: '2026-11-02T19:00', lieu: 'Caserne', convoques: 'tous' as const } };
		await expect(avec({ ouverture: maintenant, cloture: '2026-11-02T19:01' }, evenement)).rejects.toThrow('Clôture après le début de l’événement');
		await expect(avec({ ouverture: maintenant, cloture: '2026-11-02T19:00' }, evenement)).resolves.toBeGreaterThan(0);
	});

	it('événement : début à venir (date et heure), lieu, convoqués ; seulement pour le type événement', async () => {
		const { base, chef, e1, e2 } = await jeu();
		const evenement = (debut: string, convoques: 'tous' | number[] = 'tous', lieu = 'Caserne') => ({ type: 'evenement' as const, texte: 'Manœuvre', evenement: { debut, lieu, convoques } });
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-27T20:00'), maintenant)).rejects.toThrow(DonneeInvalide);
		// Date et heure : plus tôt dans la journée, c'est passé.
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-28T14:29'), maintenant)).rejects.toThrow('Événement passé');
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-28T14:30'), maintenant)).resolves.toBeGreaterThan(0);
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30'), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30T25:00'), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30T20:00', 'tous', ' '), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30T20:00', [999]), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30T20:00', []), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30T20:00', Array.from({ length: 31 }, (_, i) => i + 1)), maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', { type: 'evenement', texte: 'Sans détail' }, maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(chef), 'centre', { ...message(), evenement: { debut: '2026-10-30T20:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant)).rejects.toThrow(DonneeInvalide);
		const id = await publier(base, base.photos, acteur(chef), 'centre', evenement('2026-10-30T20:00', [e1.id, e2.id]), maintenant);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne).toMatchObject({ debut: '2026-10-30T20:00', lieu: 'Caserne', convoques: JSON.stringify([e1.id, e2.id]) });
	});

	it('mur d’équipe : les convoqués sont cette équipe', async () => {
		const { base, agent, affecter, e1, e2 } = await jeu();
		await affecter(agent, e1.id);
		const id = await publier(base, base.photos, acteur(agent), `equipe:${e1.id}`, { type: 'evenement', texte: 'Repas', evenement: { debut: '2026-11-02T19:00', lieu: 'Caserne', convoques: [e2.id] } }, maintenant);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne!.convoques).toBe(JSON.stringify([e1.id]));
	});

	it('photos : 4 au plus, JPEG ou WebP vérifiés sur les octets, 200 Ko au plus', async () => {
		const { base, agent } = await jeu();
		const avec = (photos: { type: string; donnees: Uint8Array }[]) => publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos }, maintenant);
		await expect(avec([jpeg(), jpeg(), jpeg(), jpeg(), jpeg()])).rejects.toThrow(DonneeInvalide);
		await expect(avec([png()])).rejects.toThrow(DonneeInvalide);
		await expect(avec([{ ...png(), type: 'image/jpeg' }])).rejects.toThrow(DonneeInvalide);
		await expect(avec([{ ...webp(), type: 'image/jpeg' }])).rejects.toThrow(DonneeInvalide);
		await expect(avec([jpeg(200 * 1024 + 1)])).rejects.toThrow('Photo trop lourde (200 Ko au plus)');
		await expect(avec([jpeg(200 * 1024), jpeg(), jpeg(), webp()])).resolves.toBeGreaterThan(0);
		expect(await base.select().from(photoPublication)).toHaveLength(4);
		// Un refus n'écrit rien dans la base des photos.
		expect(await base.photos.select().from(photoOctets)).toHaveLength(4);
		// Absentes (null) : aucune photo ; autre chose qu'une liste : refus net, pas d'erreur de programme.
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: null as never }, maintenant)).resolves.toBeGreaterThan(0);
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: 'x' as never }, maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [null] as never }, maintenant)).rejects.toThrow(DonneeInvalide);
	});

	it('échec de l’écriture de la publication : les octets déjà écrits sont effacés, l’erreur d’origine remonte', async () => {
		const { base, agent } = await jeu();
		await base.run(sql`create trigger panne before insert on publication begin select raise(abort, 'panne de la base'); end`);
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [jpeg(), webp()] }, maintenant)).rejects.toThrow('panne de la base');
		expect(await base.photos.select().from(photoOctets)).toEqual([]);
		// Même si l'effacement échoue aussi : c'est la première erreur qui remonte.
		await base.photos.run(sql`create trigger panne before delete on photo begin select raise(abort, 'seconde panne'); end`);
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [jpeg()] }, maintenant)).rejects.toThrow('panne de la base');
		expect(await base.select().from(publication)).toEqual([]);
	});

	it('mur en lecture seule : publier refusé', async () => {
		const { base, agent, affecter, e1 } = await jeu();
		await affecter(agent, e1.id);
		await base.update(equipe).set({ active: 0 }).where(eq(equipe.id, e1.id));
		await expect(publier(base, base.photos, acteur(agent), `equipe:${e1.id}`, message(), maintenant)).rejects.toThrow(RefusDroit);
	});

	it('maintenant mal formé refusé', async () => {
		const { base, agent } = await jeu();
		await expect(publier(base, base.photos, acteur(agent), 'vie', message(), '2026-10-28')).rejects.toThrow(DonneeInvalide);
	});
});

describe('modifier, supprimer, épingler, fermer', () => {
	it('modifier : l’auteur seulement, texte contrôlé, date de modification, journal sans texte', async () => {
		const { base, agent, chef } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', message(), maintenant);
		await expect(modifierPublication(base, acteur(chef), id, { texte: 'Pirate' }, maintenant)).rejects.toThrow(RefusDroit);
		await expect(modifierPublication(base, acteur(agent), id, { texte: '' }, maintenant)).rejects.toThrow(DonneeInvalide);
		await modifierPublication(base, acteur(agent), id, { texte: 'Corrigé' }, '2026-10-28T15:00');
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne).toMatchObject({ texte: 'Corrigé', modifieeLe: '2026-10-28T15:00' });
		const [entree] = await base.select().from(journal).where(eq(journal.action, 'modifier_publication'));
		expect(entree!.details).not.toContain('Corrigé');
	});

	it('modifier : refusé sur un mur en lecture seule ou non lisible', async () => {
		const { base, agent, affecter, e1, e2 } = await jeu();
		await affecter(agent, e1.id);
		const id = await publier(base, base.photos, acteur(agent), `equipe:${e1.id}`, message(), maintenant);
		await base.update(equipe).set({ active: 0 }).where(eq(equipe.id, e1.id));
		await expect(modifierPublication(base, acteur(agent), id, { texte: 'Corrigé' }, maintenant)).rejects.toThrow(RefusDroit);
		await base.update(equipe).set({ active: 1 }).where(eq(equipe.id, e1.id));
		await base.update(affectationEquipe).set({ equipeId: e2.id }).where(eq(affectationEquipe.personneId, agent));
		await expect(modifierPublication(base, acteur(agent), id, { texte: 'Corrigé' }, maintenant)).rejects.toThrow(RefusDroit);
		await expect(fermerCommentaires(base, acteur(agent), id, true, maintenant)).rejects.toThrow(RefusDroit);
	});

	it('supprimer : l’auteur ou un modérateur, refusé pour un autre agent ; photos et dépendances supprimées ; journal sans contenu', async () => {
		const { base, agent, autre, chef } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message('Contenu'), photos: [jpeg()] }, maintenant);
		await base.insert(jaime).values({ publicationId: id, personneId: autre });
		await base.insert(commentaire).values({ publicationId: id, auteur: `personne:${autre}`, texte: 'Bravo', creeLe: maintenant });
		await base.insert(reponseEvenement).values({ publicationId: id, personneId: autre, reponse: 'present' });
		await base.insert(voteSondage).values({ publicationId: id, personneId: autre, reponse: 0 });
		await base.insert(priseConnaissance).values({ publicationId: id, personneId: autre, le: maintenant });
		await expect(supprimerPublication(base, base.photos, acteur(autre), id, maintenant)).rejects.toThrow(RefusDroit);
		await supprimerPublication(base, base.photos, acteur(chef), id, maintenant);
		expect(await base.select().from(publication)).toHaveLength(0);
		expect(await base.select().from(photoPublication)).toHaveLength(0);
		expect(await base.photos.select().from(photoOctets)).toHaveLength(0);
		expect(await base.select().from(jaime)).toHaveLength(0);
		expect(await base.select().from(commentaire)).toHaveLength(0);
		expect(await base.select().from(reponseEvenement)).toHaveLength(0);
		expect(await base.select().from(voteSondage)).toHaveLength(0);
		expect(await base.select().from(priseConnaissance)).toHaveLength(0);
		const [entree] = await base.select().from(journal).where(eq(journal.action, 'supprimer_publication'));
		expect(entree).toMatchObject({ acteur: `personne:${chef}`, cibleId: id });
		expect(entree!.details).not.toContain('Contenu');

		const mien = await publier(base, base.photos, acteur(agent), 'vie', message(), maintenant);
		await supprimerPublication(base, base.photos, acteur(agent), mien, maintenant);
		await expect(supprimerPublication(base, base.photos, acteur(agent), mien, maintenant)).rejects.toThrow(DonneeInvalide);
	});

	it('supprimer : seules ses photos partent ; si la base des photos est en panne, la publication part quand même et ses photos restent orphelines', async () => {
		const { base, agent } = await jeu();
		const gardee = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [webp()] }, maintenant);
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [jpeg(), jpeg()] }, maintenant);
		const avant = base.requetes;
		await supprimerPublication(base, base.photos, acteur(agent), id, maintenant);
		// Droits (2) + suppression (1) + octets (1).
		expect(base.requetes - avant).toBeLessThanOrEqual(4);
		expect((await base.photos.select().from(photoOctets)).map((o) => o.type)).toEqual(['image/webp']);
		const encore = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [jpeg()] }, maintenant);
		await base.photos.run(sql`create trigger panne before delete on photo begin select raise(abort, 'panne'); end`);
		await expect(supprimerPublication(base, base.photos, acteur(agent), encore, maintenant)).resolves.toBeUndefined();
		expect((await base.select().from(publication)).map((p) => p.id)).toEqual([gardee]);
		expect(await base.photos.select().from(photoOctets)).toHaveLength(2);
	});

	it('mur en lecture seule : le modérateur supprime encore', async () => {
		const { base, chef, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, message(), maintenant);
		await base.update(equipe).set({ active: 0 }).where(eq(equipe.id, e1.id));
		await supprimerPublication(base, base.photos, acteur(chef), id, maintenant);
		expect(await base.select().from(publication)).toHaveLength(0);
	});

	it('publication d’un mur non lisible : refus', async () => {
		const { base, agent, chef, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, message(), maintenant);
		await expect(supprimerPublication(base, base.photos, acteur(agent), id, maintenant)).rejects.toThrow(RefusDroit);
		await expect(epingler(base, acteur(agent), id, true, maintenant)).rejects.toThrow(RefusDroit);
	});

	it('épingler : modérateurs seulement', async () => {
		const { base, agent, chef } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', message(), maintenant);
		await expect(epingler(base, acteur(agent), id, true, maintenant)).rejects.toThrow(RefusDroit);
		await epingler(base, acteur(chef), id, true, maintenant);
		expect((await base.select().from(publication))[0]!.epinglee).toBe(1);
		await epingler(base, superAdmin, id, false, maintenant);
		expect((await base.select().from(publication))[0]!.epinglee).toBe(0);
	});

	it('épingler : dix épinglées au plus par mur, sinon refus', async () => {
		const { base, agent, chef } = await jeu();
		await base.insert(publication).values(Array.from({ length: 10 }, (_, i) => ({ mur: 'vie', auteur: `personne:${agent}`, type: 'message' as const, texte: `n° ${i}`, creeLe: maintenant, epinglee: 1 })));
		const [premiere] = await base.select().from(publication);
		const onzieme = await publier(base, base.photos, acteur(agent), 'vie', message(), maintenant);
		const ailleurs = await publier(base, base.photos, acteur(chef), 'centre', message(), maintenant);
		await expect(epingler(base, acteur(chef), onzieme, true, maintenant)).rejects.toThrow('Dix publications sont déjà épinglées. Désépinglez-en une d’abord');
		// Une déjà épinglée le reste ; un autre mur n'est pas concerné.
		await epingler(base, acteur(chef), premiere!.id, true, maintenant);
		await epingler(base, acteur(chef), ailleurs, true, maintenant);
		await epingler(base, acteur(chef), premiere!.id, false, maintenant);
		await epingler(base, acteur(chef), onzieme, true, maintenant);
		expect((await base.select().from(publication).where(eq(publication.id, onzieme)))[0]!.epinglee).toBe(1);
	});

	it('commentaires : l’auteur ou un modérateur ferme, seul un modérateur rouvre', async () => {
		const { base, agent, autre, chef } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', message(), maintenant);
		const fermes = async () => (await base.select().from(publication))[0]!.commentairesFermes;
		const droitFermer = async (qui: number) => (await lireMur(base, acteur(qui), 'vie', {}, maintenant)).publications[0]!.droits.fermer;
		await expect(fermerCommentaires(base, acteur(autre), id, true, maintenant)).rejects.toThrow(RefusDroit);
		await fermerCommentaires(base, acteur(agent), id, true, maintenant);
		expect(await fermes()).toBe(1);
		// L'auteur ne rouvre pas : il ne passe pas outre un modérateur.
		expect(await droitFermer(agent)).toBe(false);
		await expect(fermerCommentaires(base, acteur(agent), id, false, maintenant)).rejects.toThrow(RefusDroit);
		expect(await droitFermer(chef)).toBe(true);
		await fermerCommentaires(base, acteur(chef), id, false, maintenant);
		expect(await fermes()).toBe(0);
		await fermerCommentaires(base, acteur(chef), id, true, maintenant);
		expect(await fermes()).toBe(1);
		await fermerCommentaires(base, acteur(chef), id, false, maintenant);
		expect(await droitFermer(agent)).toBe(true);
	});
});

describe('lireMur', () => {
	it('épinglées en tête, puis ordre décroissant, pages de 20 avec suite', async () => {
		const { base, agent, chef } = await jeu();
		const ids: number[] = [];
		for (let i = 0; i < 45; i++) ids.push(await publier(base, base.photos, acteur(agent), 'vie', message(`n° ${i}`), `2026-10-28T10:${String(i).padStart(2, '0')}`));
		await epingler(base, acteur(chef), ids[3]!, true, maintenant);

		const page1 = await lireMur(base, acteur(agent), 'vie', {}, maintenant);
		expect(page1.mur.cle).toBe('vie');
		expect(page1.epinglees.map((p) => p.id)).toEqual([ids[3]]);
		const attendus = ids.filter((id) => id !== ids[3]).reverse();
		expect(page1.publications.map((p) => p.id)).toEqual(attendus.slice(0, 20));
		expect(page1.suite).toBe(attendus[19]);

		const page2 = await lireMur(base, acteur(agent), 'vie', { avant: page1.suite! }, maintenant);
		expect(page2.epinglees).toEqual([]);
		expect(page2.publications.map((p) => p.id)).toEqual(attendus.slice(20, 40));
		const page3 = await lireMur(base, acteur(agent), 'vie', { avant: page2.suite! }, maintenant);
		expect(page3.publications.map((p) => p.id)).toEqual(attendus.slice(40));
		expect(page3.suite).toBeNull();

		const petite = await lireMur(base, acteur(agent), 'vie', { nombre: 5 }, maintenant);
		expect(petite.publications).toHaveLength(5);
	});

	it('vue complète d’une publication pour l’acteur', async () => {
		const { base, agent, autre, chef } = await jeu();
		const id = await publier(
			base,
			base.photos,
			acteur(chef),
			'vie',
			{ type: 'evenement', texte: 'Repas', priseDeConnaissance: false, evenement: { debut: '2026-11-02T19:00', lieu: 'Caserne', convoques: 'tous' }, sondage: { question: 'Dessert ?', reponses: ['Oui', 'Non', 'Peut-être'], ...dates, cloture: '2026-11-02T19:00' }, photos: [jpeg(), webp()] },
			maintenant
		);
		await base.insert(jaime).values([
			{ publicationId: id, personneId: agent },
			{ publicationId: id, personneId: autre }
		]);
		await base.insert(commentaire).values({ publicationId: id, auteur: `personne:${autre}`, texte: 'Super', creeLe: maintenant });
		await base.insert(reponseEvenement).values([
			{ publicationId: id, personneId: agent, reponse: 'present' },
			{ publicationId: id, personneId: autre, reponse: 'present' },
			{ publicationId: id, personneId: chef, reponse: 'incertain' }
		]);
		await base.insert(voteSondage).values([
			{ publicationId: id, personneId: agent, reponse: 2 },
			{ publicationId: id, personneId: autre, reponse: 0 }
		]);
		const photos = (await base.select({ id: photoPublication.id }).from(photoPublication).orderBy(photoPublication.ordre)).map((p) => p.id);

		const { publications } = await lireMur(base, acteur(agent), 'vie', {}, maintenant);
		expect(publications[0]).toEqual({
			id,
			cle: 'vie',
			auteur: { prenom: 'Chef', nom: 'Test', couleur: null, role: 'Chef de centre', ecrireA: chef },
			comite: null,
			type: 'evenement',
			texte: 'Repas',
			creeLe: maintenant,
			modifieeLe: null,
			modifieePar: null,
			epinglee: false,
			commentairesFermes: false,
			annulee: false,
			photos,
			pdf: null,
			jaime: 2,
			commentaires: 1,
			jaimeParMoi: true,
			evenement: {
				debut: '2026-11-02T19:00',
				fin: null,
				lieu: 'Caserne',
				convoques: 'tous',
				convoque: true,
				moment: 'avenir',
				reponse: 'present',
				compte: { present: 2, absent: 0, incertain: 1 },
				presents: [
					{ prenom: 'Agent', nom: 'Test', couleur: null },
					{ prenom: 'Autre', nom: 'Test', couleur: null }
				]
			},
			sondage: { question: 'Dessert ?', reponses: ['Oui', 'Non', 'Peut-être'], plusieurs: false, seul: null, nominatif: false, ouverture: maintenant, cloture: '2026-11-02T19:00', etat: 'ouvert', resultats: [1, 0, 1], votes: [2], votants: 2 },
			priseDeConnaissance: null,
			derniersCommentaires: [{ id: expect.any(Number), auteur: { prenom: 'Autre', nom: 'Test' }, texte: 'Super', creeLe: maintenant, supprimable: false, photos: [] }],
			droits: { modifier: false, supprimer: false, epingler: false, fermer: false, suivre: false }
		});
		const vueChef = (await lireMur(base, acteur(chef), 'vie', {}, maintenant)).publications[0]!;
		expect(vueChef.droits).toEqual({ modifier: true, supprimer: true, epingler: true, fermer: true, suivre: true });
		expect(vueChef.jaimeParMoi).toBe(false);
		expect(vueChef.sondage!.votes).toEqual([]);
		expect(vueChef.evenement!.reponse).toBe('incertain');
		// Pendant l'événement (3 h, sans heure de fin), puis après : on ne peut plus y répondre.
		const moment = async (quand: string) => (await lireMur(base, acteur(agent), 'vie', {}, quand)).publications[0]!.evenement!.moment;
		expect([await moment('2026-11-02T19:00'), await moment('2026-11-02T21:59'), await moment('2026-11-02T22:00')]).toEqual(['enCours', 'enCours', 'passe']);
	});

	it('résultats du sondage : seulement à qui a voté, à l’auteur et aux modérateurs', async () => {
		const { base, agent, autre, chef, nouvelle } = await jeu();
		const tiers = await nouvelle('Tiers');
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), sondage: { question: 'Pizza ?', reponses: ['Oui', 'Non'], ...dates } }, maintenant);
		await base.insert(voteSondage).values({ publicationId: id, personneId: autre, reponse: 1 });
		const sondage = async (qui: Acteur) => (await lireMur(base, qui, 'vie', {}, maintenant)).publications[0]!.sondage!;
		expect(await sondage(acteur(autre))).toMatchObject({ resultats: [0, 1], votes: [1], votants: 1 });
		expect(await sondage(acteur(agent))).toMatchObject({ resultats: [0, 1], votes: [] });
		expect(await sondage(acteur(chef))).toMatchObject({ resultats: [0, 1] });
		expect(await sondage(superAdmin)).toMatchObject({ resultats: [0, 1] });
		// Ni résultats ni nombre de votants à qui n'a pas voté.
		expect(await sondage(acteur(tiers))).toEqual({ question: 'Pizza ?', reponses: ['Oui', 'Non'], plusieurs: false, seul: null, nominatif: false, ...dates, etat: 'ouvert', resultats: null, votes: [], votants: null });
		expect((await lirePublication(base, acteur(tiers), id, maintenant)).publication.sondage!.resultats).toBeNull();
	});

	it('état du sondage : à venir sans résultats, ouvert, fermé avec résultats pour tous', async () => {
		const { base, agent, autre, chef, nouvelle } = await jeu();
		const tiers = await nouvelle('Tiers');
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), sondage: { question: 'Pizza ?', reponses: ['Oui', 'Non'], ouverture: '2026-10-30T08:00', cloture: '2026-11-04T14:30' } }, maintenant);
		const sondage = async (qui: Acteur, a: string) => (await lireMur(base, qui, 'vie', {}, a)).publications[0]!.sondage!;
		expect(await sondage(acteur(agent), maintenant)).toMatchObject({ etat: 'avenir', resultats: null });
		expect(await sondage(acteur(chef), maintenant)).toMatchObject({ etat: 'avenir', resultats: null });
		expect(await sondage(acteur(tiers), '2026-10-30T08:00')).toMatchObject({ etat: 'ouvert', resultats: null });
		await base.insert(voteSondage).values({ publicationId: id, personneId: autre, reponse: 1 });
		expect(await sondage(acteur(tiers), '2026-11-04T14:29')).toMatchObject({ etat: 'ouvert', resultats: null });
		expect(await sondage(acteur(tiers), '2026-11-04T14:30')).toMatchObject({ etat: 'ferme', resultats: [0, 1], votes: [], votants: 1 });
		expect((await lirePublication(base, acteur(tiers), id, '2026-11-05T09:00')).publication.sondage).toMatchObject({ etat: 'ferme', resultats: [0, 1] });
	});

	it('sondage sans dates (publié avant les dates) : ouvert, sans dates, jamais fermé', async () => {
		const { base, agent, nouvelle } = await jeu();
		const tiers = await nouvelle('Tiers');
		const [{ id }] = await base.insert(publication).values({ mur: 'vie', auteur: `personne:${agent}`, type: 'message', texte: 'Ancien', creeLe: '2026-01-01T10:00', sondageQuestion: 'Pizza ?', sondageReponses: '["Oui","Non"]' }).returning({ id: publication.id });
		const vue = (await lireMur(base, acteur(tiers), 'vie', {}, '2030-01-01T10:00')).publications[0]!;
		expect(vue.id).toBe(id);
		expect(vue.sondage).toMatchObject({ ouverture: null, cloture: null, etat: 'ouvert', resultats: null });
	});

	it('convoqué : « tous » ou son équipe en cours ; jamais le super administrateur', async () => {
		const { base, agent, autre, chef, affecter, e1, e2 } = await jeu();
		await affecter(agent, e1.id);
		await affecter(autre, e2.id);
		await publier(base, base.photos, acteur(chef), 'centre', { type: 'evenement', texte: 'Manœuvre', evenement: { debut: '2026-11-02T19:00', lieu: 'Caserne', convoques: [e1.id] } }, maintenant);
		const convoque = async (qui: Acteur, cle = 'centre') => (await lireMur(base, qui, cle, {}, maintenant)).publications[0]!.evenement!.convoque;
		expect(await convoque(acteur(agent))).toBe(true);
		expect(await convoque(acteur(autre))).toBe(false);
		expect(await convoque(acteur(chef))).toBe(false);
		expect(await convoque(superAdmin)).toBe(false);
		await publier(base, base.photos, acteur(chef), 'vie', { type: 'evenement', texte: 'Repas', evenement: { debut: '2026-11-02T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		expect(await convoque(acteur(autre), 'vie')).toBe(true);
		expect(await convoque(superAdmin, 'vie')).toBe(false);
	});

	it('limites D1 : 10 épinglées au plus, pages de 30 au plus, jamais plus de 90 paramètres par requête', async () => {
		const { base, agent, chef } = await jeu();
		const lignes = Array.from({ length: 60 }, (_, i) => ({ mur: 'vie', auteur: `personne:${i % 2 ? agent : chef}`, type: 'message' as const, texte: `n° ${i}`, creeLe: maintenant, epinglee: i < 15 ? 1 : 0 }));
		for (let i = 0; i < 60; i += 10) await base.insert(publication).values(lignes.slice(i, i + 10));
		const ids = (await base.select({ id: publication.id }).from(publication).orderBy(publication.id)).map((p) => p.id);
		await base.insert(jaime).values(ids.map((id) => ({ publicationId: id, personneId: chef })));
		base.parametresMax = 0;
		const page = await lireMur(base, acteur(agent), 'vie', { nombre: 100 }, maintenant);
		expect(page.epinglees.map((p) => p.id)).toEqual(ids.slice(5, 15).reverse());
		expect(page.publications).toHaveLength(30);
		expect(base.parametresMax).toBeGreaterThan(30);
		expect(base.parametresMax).toBeLessThanOrEqual(90);
	});

	it('prise de connaissance demandée, faite ou non par l’acteur ; auteur super administrateur', async () => {
		const { base, agent, autre } = await jeu();
		const id = await publier(base, base.photos, superAdmin, 'centre', { type: 'annonce', texte: 'Lire', priseDeConnaissance: true }, maintenant);
		await base.insert(priseConnaissance).values({ publicationId: id, personneId: agent, le: maintenant });
		const vue = (await lireMur(base, acteur(agent), 'centre', {}, maintenant)).publications[0]!;
		expect(vue.priseDeConnaissance).toEqual({ le: maintenant, faites: 1, attendues: 3 });
		expect(vue.auteur).toEqual({ prenom: 'Super', nom: 'administrateur', couleur: null, role: null, ecrireA: null });
		expect((await lireMur(base, acteur(autre), 'centre', {}, maintenant)).publications[0]!.priseDeConnaissance).toEqual({ le: null, faites: 1, attendues: 3 });
		const duSuper = (await lireMur(base, superAdmin, 'centre', {}, maintenant)).publications[0]!;
		expect(duSuper.droits).toEqual({ modifier: true, supprimer: true, epingler: true, fermer: true, suivre: true });
	});

	it('l’auteur d’un mur où il publie : modifier, supprimer, fermer, pas épingler', async () => {
		const { base, agent } = await jeu();
		await publier(base, base.photos, acteur(agent), 'vie', message(), maintenant);
		const vue = (await lireMur(base, acteur(agent), 'vie', {}, maintenant)).publications[0]!;
		expect(vue.droits).toEqual({ modifier: true, supprimer: true, epingler: false, fermer: true, suivre: true });
	});

	it('marque la visite du mur (pas pour le super administrateur)', async () => {
		const { base, agent } = await jeu();
		await lireMur(base, acteur(agent), 'vie', {}, maintenant);
		await lireMur(base, acteur(agent), 'vie', {}, '2026-10-28T16:00');
		await lireMur(base, superAdmin, 'vie', {}, maintenant);
		expect(await base.select().from(visiteMur)).toEqual([{ personneId: agent, mur: 'vie', vueLe: '2026-10-28T16:00' }]);
	});

	it('les 2 derniers commentaires de chaque publication, du plus ancien au plus récent', async () => {
		const { base, agent, autre, chef } = await jeu();
		const a = await publier(base, base.photos, acteur(agent), 'vie', message('A'), maintenant);
		const b = await publier(base, base.photos, acteur(agent), 'vie', message('B'), maintenant);
		for (const [i, texte] of ['un', 'deux', 'trois'].entries())
			await base.insert(commentaire).values({ publicationId: a, auteur: `personne:${i === 2 ? agent : autre}`, texte, creeLe: `2026-10-28T15:0${i}` });
		await base.insert(commentaire).values({ publicationId: b, auteur: 'super:admin@exemple.fr', texte: 'seul', creeLe: maintenant });
		const vue = async (qui: Acteur) => (await lireMur(base, qui, 'vie', {}, maintenant)).publications;
		const [pb, pa] = await vue(acteur(agent));
		expect(pa!.commentaires).toBe(3);
		expect(pa!.derniersCommentaires.map((c) => [c.texte, c.auteur.prenom, c.supprimable])).toEqual([
			['deux', 'Autre', false],
			['trois', 'Agent', true]
		]);
		expect(pb!.derniersCommentaires.map((c) => [c.texte, c.auteur])).toEqual([['seul', { prenom: 'Super', nom: 'administrateur' }]]);
		// Le modérateur peut supprimer tout commentaire.
		expect((await vue(acteur(chef)))[1]!.derniersCommentaires.map((c) => c.supprimable)).toEqual([true, true]);
	});

	it('audience : membres naturels du mur ce jour-là (équipe : membres et chef ; Le centre : agents avec accès, sans les extérieurs)', async () => {
		const { base, agent, autre, chef, nouvelle, nommer, affecter, e1 } = await jeu();
		const chefEquipe = await nouvelle('Chefequipe');
		await nommer(chefEquipe, 'Chef de garde', { type: 'equipe', id: e1.id });
		await affecter(agent, e1.id);
		await affecter(autre, e1.id);
		const [reserve] = await base.select().from(profil).where(eq(profil.typePersonne, 'exterieur'));
		const [exterieur] = await base.insert(personne).values({ email: 'ext@exemple.fr', prenom: 'Ext', nom: 'Test', profilId: reserve!.id, statut: 'operationnel' }).returning();
		await affecter(exterieur!.id, e1.id);
		const parti = await nouvelle('Parti');
		await affecter(parti, e1.id);
		await base.update(personne).set({ statut: 'parti' }).where(eq(personne.id, parti));
		expect((await lireMur(base, acteur(chef), `equipe:${e1.id}`, {}, maintenant)).audience).toBe(3);
		expect((await lireMur(base, acteur(agent), 'centre', {}, maintenant)).audience).toBe(4);
	});

	it('« sienne » : le mur de l’équipe de l’acteur (membre ou chef de garde) ; pas pour le chef de centre ni un autre mur', async () => {
		const { base, agent, chef, nouvelle, nommer, affecter, e1, e2 } = await jeu();
		await affecter(agent, e1.id);
		const chefEquipe = await nouvelle('Chefequipe');
		await nommer(chefEquipe, 'Chef de garde', { type: 'equipe', id: e2.id });
		const sienne = async (qui: Acteur, cle: string) => (await lireMur(base, qui, cle, {}, maintenant)).sienne;
		expect(await sienne(acteur(agent), `equipe:${e1.id}`)).toBe(true);
		expect(await sienne(acteur(chefEquipe), `equipe:${e2.id}`)).toBe(true);
		expect(await sienne(acteur(chef), `equipe:${e1.id}`)).toBe(false);
		expect(await sienne(superAdmin, `equipe:${e1.id}`)).toBe(false);
		expect(await sienne(acteur(agent), 'vie')).toBe(false);
	});

	it('auteur : couleur de son équipe en cours et premier rôle tenu ; auteur parti sans couleur ni rôle', async () => {
		const { base, agent, autre, chef, nouvelle, nommer, affecter, e1 } = await jeu();
		const adjoint = await nouvelle('Adjoint');
		await nommer(adjoint, 'Chef de centre adjoint', { type: 'centre' });
		const chefEquipe = await nouvelle('Chefequipe');
		await nommer(chefEquipe, 'Chef de garde', { type: 'equipe', id: e1.id });
		await nommer(chef, 'Chef de garde', { type: 'equipe', id: e1.id });
		await affecter(chef, e1.id);
		await affecter(autre, e1.id);
		for (const qui of [chef, adjoint, chefEquipe, agent, autre]) await publier(base, base.photos, acteur(qui), 'vie', message(), maintenant);
		await base.update(personne).set({ statut: 'parti' }).where(eq(personne.id, autre));
		const auteurs = (await lireMur(base, acteur(agent), 'vie', {}, maintenant)).publications.map((p) => p.auteur).reverse();
		// `ecrireA` : à qui répondre en privé ; ni soi-même, ni un agent parti.
		expect(auteurs).toEqual([
			{ prenom: 'Chef', nom: 'Test', couleur: e1.couleur, role: 'Chef de centre', ecrireA: chef },
			{ prenom: 'Adjoint', nom: 'Test', couleur: null, role: 'Adjoint', ecrireA: adjoint },
			{ prenom: 'Chefequipe', nom: 'Test', couleur: null, role: 'Chef de garde', ecrireA: chefEquipe },
			{ prenom: 'Agent', nom: 'Test', couleur: null, role: null, ecrireA: null },
			{ prenom: 'Autre', nom: 'Test', couleur: null, role: null, ecrireA: null }
		]);
	});

	it('prise de connaissance : faites parmi les membres naturels, sur les attendus ; l’auteur n’est pas attendu', async () => {
		const { base, agent, autre, chef, nouvelle, nommer, affecter, e1 } = await jeu();
		const chefEquipe = await nouvelle('Chefequipe');
		await nommer(chefEquipe, 'Chef de garde', { type: 'equipe', id: e1.id });
		await affecter(agent, e1.id);
		await affecter(autre, e1.id);
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, { type: 'annonce', texte: 'Lire', priseDeConnaissance: true }, maintenant);
		await base.insert(priseConnaissance).values([
			{ publicationId: id, personneId: agent, le: maintenant },
			// Le chef de centre supervise l'équipe sans en être membre : il ne compte pas.
			{ publicationId: id, personneId: chef, le: maintenant }
		]);
		expect((await lireMur(base, acteur(chef), `equipe:${e1.id}`, {}, maintenant)).publications[0]!.priseDeConnaissance).toEqual({ le: maintenant, faites: 1, attendues: 3 });
		const parLeChefEquipe = await publier(base, base.photos, acteur(chefEquipe), `equipe:${e1.id}`, { type: 'annonce', texte: 'Lire', priseDeConnaissance: true }, maintenant);
		const vue = (await lireMur(base, acteur(agent), `equipe:${e1.id}`, {}, maintenant)).publications.find((p) => p.id === parLeChefEquipe)!;
		expect(vue.priseDeConnaissance).toEqual({ le: null, faites: 0, attendues: 2 });
	});

	it('événement : les 3 premiers présents, avec la couleur de leur équipe', async () => {
		const { base, agent, chef, nouvelle, affecter, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), 'vie', { type: 'evenement', texte: 'Repas', evenement: { debut: '2026-11-02T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		const presents = [];
		for (const prenom of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) presents.push(await nouvelle(prenom));
		await affecter(presents[0]!, e1.id);
		await base.insert(reponseEvenement).values({ publicationId: id, personneId: agent, reponse: 'absent' });
		for (const p of presents) await base.insert(reponseEvenement).values({ publicationId: id, personneId: p, reponse: 'present' });
		const ev = (await lireMur(base, acteur(agent), 'vie', {}, maintenant)).publications[0]!.evenement!;
		expect(ev.compte.present).toBe(5);
		expect(ev.presents).toEqual([
			{ prenom: 'Un', nom: 'Test', couleur: e1.couleur },
			{ prenom: 'Deux', nom: 'Test', couleur: null },
			{ prenom: 'Trois', nom: 'Test', couleur: null }
		]);
	});

	it('mur non lisible : refus', async () => {
		const { base, agent, e1 } = await jeu();
		await expect(lireMur(base, acteur(agent), `equipe:${e1.id}`, {}, maintenant)).rejects.toThrow(RefusDroit);
	});

	it('mur de 300 publications : 3 requêtes', async () => {
		const { base, agent, autre, chef } = await jeu();
		const lignes = Array.from({ length: 300 }, (_, i) => ({ mur: 'vie', auteur: `personne:${i % 2 ? agent : autre}`, type: 'message' as const, texte: `n° ${i}`, creeLe: `2026-10-${String(1 + (i % 27)).padStart(2, '0')}T10:00`, epinglee: i < 3 ? 1 : 0 }));
		for (let i = 0; i < 300; i += 50) await base.insert(publication).values(lignes.slice(i, i + 50));
		const ids = (await base.select({ id: publication.id }).from(publication).orderBy(publication.id)).map((p) => p.id);
		await base.insert(jaime).values(ids.map((id) => ({ publicationId: id, personneId: chef })));
		await base.insert(photoPublication).values(ids.slice(-10).map((id, i) => ({ publicationId: id, ordre: 0, type: 'image/jpeg' as const, photoId: i + 1 })));
		const avant = base.requetes;
		const page = await lireMur(base, acteur(chef), 'vie', {}, maintenant);
		const requetes = base.requetes - avant;
		expect(requetes).toBe(3);
		expect(page.epinglees).toHaveLength(3);
		expect(page.publications).toHaveLength(20);
		expect(page.publications.every((p) => p.jaimeParMoi && p.jaime === 1)).toBe(true);
		expect(page.publications.filter((p) => p.photos.length === 1)).toHaveLength(10);
	});
});

describe('lirePublication', () => {
	it('la publication vue par l’acteur, tous ses commentaires, sans marquer la visite', async () => {
		const { base, agent, autre } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', { type: 'annonce', texte: 'Lire' }, maintenant);
		for (const texte of ['un', 'deux', 'trois']) await base.insert(commentaire).values({ publicationId: id, auteur: `personne:${autre}`, texte, creeLe: maintenant });
		await base.insert(jaime).values({ publicationId: id, personneId: agent });
		const avant = base.requetes;
		const lu = await lirePublication(base, acteur(agent), id, maintenant);
		expect(base.requetes - avant).toBeLessThanOrEqual(4);
		expect(lu.mur).toMatchObject({ cle: 'vie', peutPublier: true });
		expect(lu.publication).toMatchObject({ id, texte: 'Lire', jaime: 1, jaimeParMoi: true, commentaires: 3 });
		expect(lu.publication.derniersCommentaires.map((c) => c.texte)).toEqual(['deux', 'trois']);
		expect(lu.commentaires.map((c) => c.texte)).toEqual(['un', 'deux', 'trois']);
		expect(await base.select().from(visiteMur)).toEqual([]);
	});

	it('refus : publication inconnue, mur non lisible ; le super administrateur lit', async () => {
		const { base, agent, chef, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, message(), maintenant);
		await expect(lirePublication(base, acteur(agent), id, maintenant)).rejects.toThrow(RefusDroit);
		await expect(lirePublication(base, acteur(agent), 999, maintenant)).rejects.toThrow(DonneeInvalide);
		expect((await lirePublication(base, superAdmin, id, maintenant)).publication.droits.epingler).toBe(true);
	});
});

describe('textePublication', () => {
	it('le texte d’une publication dont l’acteur lit le mur, en 2 requêtes ; refus sinon', async () => {
		const { base, agent, chef, e1 } = await jeu();
		const vie = await publier(base, base.photos, acteur(chef), 'vie', message('Repas de Noël'), maintenant);
		const equipe = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, message('Réservé à l’équipe'), maintenant);
		const avant = base.requetes;
		expect(await textePublication(base, acteur(agent), vie, aujourdhui)).toBe('Repas de Noël');
		expect(base.requetes - avant).toBeLessThanOrEqual(2);
		await expect(textePublication(base, acteur(agent), equipe, aujourdhui)).rejects.toThrow(RefusDroit);
		await expect(textePublication(base, acteur(agent), 999, aujourdhui)).rejects.toThrow(DonneeInvalide);
	});
});

describe('photo', () => {
	it('rend la photo à qui lit le mur, refuse sinon', async () => {
		const { base, agent, chef, affecter, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, { ...message(), photos: [webp()] }, maintenant);
		const [{ id: idPhoto }] = await base.select({ id: photoPublication.id }).from(photoPublication).where(eq(photoPublication.publicationId, id));
		await expect(photo(base, base.photos, acteur(agent), idPhoto!, aujourdhui)).rejects.toThrow(RefusDroit);
		await affecter(agent, e1.id);
		const rendue = await photo(base, base.photos, acteur(agent), idPhoto!, aujourdhui);
		expect(rendue.type).toBe('image/webp');
		expect(rendue.donnees).toBeInstanceOf(Uint8Array);
		expect(rendue.donnees).toEqual(webp().donnees);
		await expect(photo(base, base.photos, acteur(agent), 9999, aujourdhui)).rejects.toThrow(DonneeInvalide);
	});

	it('vérifie l’accès dans la base principale avant de lire la base des photos ; octets absents : photo inconnue', async () => {
		const { base, agent, chef, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, { ...message(), photos: [webp()] }, maintenant);
		const [{ id: idPhoto }] = await base.select({ id: photoPublication.id }).from(photoPublication).where(eq(photoPublication.publicationId, id));
		await base.photos.delete(photoOctets);
		await expect(photo(base, base.photos, acteur(agent), idPhoto!, aujourdhui)).rejects.toThrow(RefusDroit);
		await expect(photo(base, base.photos, acteur(chef), idPhoto!, aujourdhui)).rejects.toThrow('Photo inconnue');
	});
});

describe('remplissagePhotos', () => {
	// Prudent : 500 Mo comptés en millions d'octets, un peu moins que 500 × 1024 × 1024.
	const MO = 1000 * 1000;
	const ajouter = (base: Awaited<ReturnType<typeof baseDeTest>>, taille: number) =>
		base.photos.insert(photoOctets).values({ type: 'image/jpeg', ...enTexte(jpeg(4).donnees), taille, creeLe: maintenant });

	it('somme des tailles en une requête, sur 500 Mo ; alerte à partir de 80 %', async () => {
		const base = await baseDeTest();
		const avant = base.requetes;
		expect(await remplissagePhotos(base.photos)).toEqual({ octets: 0, limite: 500 * MO, alerte: false });
		expect(base.requetes - avant).toBe(1);
		await ajouter(base, 120 * MO);
		await ajouter(base, 280 * MO - 1);
		expect(await remplissagePhotos(base.photos)).toEqual({ octets: 400 * MO - 1, limite: 500 * MO, alerte: false });
		await ajouter(base, 1);
		expect(await remplissagePhotos(base.photos)).toEqual({ octets: 400 * MO, limite: 500 * MO, alerte: true });
	});
});

describe('conservation des publications (tâche de nuit)', () => {
	const vieux = '2024-09-01T10:00';
	const avant = '2024-11-07';

	// Une publication et tout ce qui en dépend : photo, commentaire, j'aime, réponse, vote, prise de connaissance, notifications.
	async function avecTout(base: Awaited<ReturnType<typeof jeu>>['base'], auteur: number, autre: number, quand: string, debut = '2024-09-10T19:00') {
		// Publiée maintenant (le chef n'a son rôle que depuis 2026), puis vieillie.
		const id = await publier(base, base.photos, acteur(auteur), 'centre', { type: 'evenement', texte: 'Manœuvre', evenement: { debut: '2026-12-01T19:00', lieu: 'Caserne', convoques: 'tous' }, photos: [jpeg()] }, maintenant);
		await base.update(publication).set({ creeLe: quand, debut }).where(eq(publication.id, id));
		const [c] = await base.insert(commentaire).values({ publicationId: id, auteur: `personne:${autre}`, texte: 'Présent', creeLe: quand }).returning();
		await base.insert(jaime).values({ publicationId: id, personneId: autre });
		await base.insert(reponseEvenement).values({ publicationId: id, personneId: autre, reponse: 'present' });
		await base.insert(voteSondage).values({ publicationId: id, personneId: autre, reponse: 0 });
		await base.insert(priseConnaissance).values({ publicationId: id, personneId: autre, le: quand });
		await base.insert(notification).values([
			{ personneId: autre, publicationId: id, creeLe: quand },
			{ personneId: auteur, publicationId: id, commentaireId: c!.id, creeLe: quand }
		]);
		return id;
	}
	const de = async (id: number) => ({
		publication: (await base_.select().from(publication).where(eq(publication.id, id))).length,
		photos: (await base_.select().from(photoPublication).where(eq(photoPublication.publicationId, id))).length,
		commentaires: (await base_.select().from(commentaire).where(eq(commentaire.publicationId, id))).length,
		jaime: (await base_.select().from(jaime).where(eq(jaime.publicationId, id))).length,
		reponses: (await base_.select().from(reponseEvenement).where(eq(reponseEvenement.publicationId, id))).length,
		votes: (await base_.select().from(voteSondage).where(eq(voteSondage.publicationId, id))).length,
		prises: (await base_.select().from(priseConnaissance).where(eq(priseConnaissance.publicationId, id))).length,
		notifications: (await base_.select().from(notification).where(eq(notification.publicationId, id))).length
	});
	let base_: Awaited<ReturnType<typeof jeu>>['base'];
	const tout = { publication: 1, photos: 1, commentaires: 1, jaime: 1, reponses: 1, votes: 1, prises: 1, notifications: 2 };
	const rien = { publication: 0, photos: 0, commentaires: 0, jaime: 0, reponses: 0, votes: 0, prises: 0, notifications: 0 };

	it('efface les publications d’avant la limite, avec tout ce qui en dépend et leurs photos ; l’épinglée et les récentes restent, et rien d’autre n’est touché', async () => {
		const { base, chef, agent } = await jeu();
		base_ = base;
		const ancienne = await avecTout(base, chef, agent, vieux);
		const epinglee = await avecTout(base, chef, agent, vieux);
		await epingler(base, acteur(chef), epinglee, true, maintenant);
		const limite = await avecTout(base, chef, agent, `${avant}T00:00`, '2024-11-10T19:00');
		const recente = await avecTout(base, chef, agent, maintenant, '2026-11-10T19:00');
		// La manœuvre du planning annoncée par l'ancienne publication reste, sans sa publication (elle n'est pas réannoncée).
		await base.insert(manoeuvre).values({ debut: '2024-09-10T19:00', theme: 'Sport', lieu: 'Caserne', convoques: '"tous"', publicationId: ancienne, annonceeLe: vieux });
		await base.insert(visiteMur).values({ personneId: agent, mur: 'centre', vueLe: vieux });
		const photosAvant = (await base.photos.select().from(photoOctets)).length;
		const journalAvant = (await base.select().from(journal)).length;
		const [photoAncienne] = await base.select().from(photoPublication).where(eq(photoPublication.publicationId, ancienne));

		expect(await effacerVieillesPublications(base, base.photos, avant)).toBe(1);

		expect(await de(ancienne)).toEqual(rien);
		for (const id of [epinglee, limite, recente]) expect(await de(id), `publication ${id}`).toEqual(tout);
		const octets = await base.photos.select({ id: photoOctets.id }).from(photoOctets);
		expect(octets).toHaveLength(photosAvant - 1);
		expect(octets.map((o) => o.id)).not.toContain(photoAncienne!.photoId);
		// Aucune ligne orpheline : chaque dépendance pointe vers une publication qui existe.
		const restantes = new Set((await base.select({ id: publication.id }).from(publication)).map((p) => p.id));
		const references = [
			...(await base.select({ id: photoPublication.publicationId }).from(photoPublication)),
			...(await base.select({ id: commentaire.publicationId }).from(commentaire)),
			...(await base.select({ id: jaime.publicationId }).from(jaime)),
			...(await base.select({ id: reponseEvenement.publicationId }).from(reponseEvenement)),
			...(await base.select({ id: voteSondage.publicationId }).from(voteSondage)),
			...(await base.select({ id: priseConnaissance.publicationId }).from(priseConnaissance)),
			...(await base.select({ id: notification.publicationId }).from(notification))
		];
		expect(references.filter((r) => !restantes.has(r.id))).toEqual([]);
		expect(await base.select({ publicationId: manoeuvre.publicationId, annonceeLe: manoeuvre.annonceeLe }).from(manoeuvre)).toEqual([{ publicationId: null, annonceeLe: vieux }]);
		expect(await base.select().from(visiteMur)).toHaveLength(1);
		expect(await base.select().from(journal)).toHaveLength(journalAvant);
		// Désépinglée, elle part la nuit suivante.
		await epingler(base, acteur(chef), epinglee, false, maintenant);
		expect(await effacerVieillesPublications(base, base.photos, avant)).toBe(1);
		expect(await de(epinglee)).toEqual(rien);
	});

	it('un événement publié avant la limite, mais daté après, est gardé ; rien à effacer : une requête', async () => {
		const { base, chef } = await jeu();
		const [{ id }] = await base.insert(publication).values({ mur: 'centre', auteur: `personne:${chef}`, type: 'evenement', texte: 'Sainte-Barbe', creeLe: vieux, debut: '2024-12-04T12:00', lieu: 'Caserne', convoques: '"tous"' }).returning({ id: publication.id });
		const requetes = base.requetes;
		expect(await effacerVieillesPublications(base, base.photos, avant)).toBe(0);
		expect(base.requetes - requetes).toBe(1);
		expect(await base.select({ id: publication.id }).from(publication)).toEqual([{ id }]);
	});

	it('par lots de 100, 5 au plus par nuit : le reste part la nuit suivante', async () => {
		const { base, chef } = await jeu();
		await base.insert(publication).values(Array.from({ length: 601 }, (_, i) => ({ mur: 'centre', auteur: `personne:${chef}`, type: 'message' as const, texte: `Vieux ${i}`, creeLe: vieux })));
		const requetes = base.requetes;
		expect(await effacerVieillesPublications(base, base.photos, avant)).toBe(500);
		// Sans photos : une requête par lot.
		expect(base.requetes - requetes).toBe(5);
		expect(await effacerVieillesPublications(base, base.photos, avant)).toBe(101);
		expect(await base.select().from(publication)).toHaveLength(0);
	});

	it('trouve les vieilles publications par un index, sans parcourir toute la table (ni celle des manœuvres)', async () => {
		const { base, chef } = await jeu();
		await base.insert(publication).values({ mur: 'centre', auteur: `personne:${chef}`, type: 'message', texte: 'Vieux', creeLe: vieux });
		base.jouees.length = 0;
		await effacerVieillesPublications(base, base.photos, avant);
		const effacement = base.jouees.find((r) => r.sql.startsWith('delete from "publication"'))!;
		const plan = base.plan(effacement);
		expect(plan.filter((l) => l.startsWith('SCAN')), plan.join('\n')).toEqual([]);
		expect(plan).toContain('SEARCH publication USING INDEX publication_conservation (epinglee=? AND cree_le<?)');
	});

	it('refuse une date mal formée', async () => {
		const { base } = await jeu();
		await expect(effacerVieillesPublications(base, base.photos, '2024-13-01')).rejects.toThrow(DonneeInvalide);
	});
});

describe('publier au nom d’un comité', () => {
	async function jeuComite() {
		const j = await jeu();
		const rapporteur = await j.nouvelle('Rapporteur');
		await j.nommer(rapporteur, 'Rapporteur de comité', { type: 'comite', id: j.amicale.id });
		return { ...j, rapporteur };
	}
	const auNom = (comiteId: number, texte = 'Repas de Sainte-Barbe') => ({ ...message(texte), comiteId });

	it('le rapporteur publie dans Vie du centre au nom du comité ; il reste l’auteur ; journal avec le nom du comité ; aucune requête de plus', async () => {
		const { base, rapporteur, amicale } = await jeuComite();
		const avant = base.requetes;
		const id = await publier(base, base.photos, acteur(rapporteur), 'vie', auNom(amicale.id), maintenant);
		expect(base.requetes - avant).toBe(2);
		const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
		expect(ligne).toMatchObject({ mur: 'vie', auteur: `personne:${rapporteur}`, comiteId: amicale.id });
		const [entree] = await base.select().from(journal).where(eq(journal.action, 'publier'));
		expect(JSON.parse(entree!.details!)).toMatchObject({ mur: 'vie', comite: 'Amicale' });
		// Sans comité : rien ne change.
		const moi = await publier(base, base.photos, acteur(rapporteur), 'vie', message(), maintenant);
		expect((await base.select().from(publication).where(eq(publication.id, moi)))[0]!.comiteId).toBeNull();
	});

	it('refusé pour un simple membre, un ancien rapporteur, le chef de centre qui n’est pas rapporteur, un comité dissous', async () => {
		const { base, agent, chef, nommer, nouvelle, rapporteur, amicale } = await jeuComite();
		await nommer(agent, 'Membre de comité', { type: 'comite', id: amicale.id });
		await expect(publier(base, base.photos, acteur(agent), 'vie', auNom(amicale.id), maintenant)).rejects.toThrow(RefusDroit);
		await expect(publier(base, base.photos, acteur(chef), 'vie', auNom(amicale.id), maintenant)).rejects.toThrow(RefusDroit);
		const ancien = await nouvelle('Ancien');
		const [r] = await base.select().from(responsabilite).where(eq(responsabilite.nom, 'Rapporteur de comité'));
		await base.insert(attribution).values({ personneId: ancien, responsabiliteId: r!.id, perimetreType: 'comite', perimetreId: amicale.id, debut: '2026-01-01', fin: '2026-06-30', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		await expect(publier(base, base.photos, acteur(ancien), 'vie', auNom(amicale.id), maintenant)).rejects.toThrow(RefusDroit);
		// Le super administrateur, et une personne d'un profil extérieur qui écrit dans Vie du centre, même nommée rapporteur.
		await expect(publier(base, base.photos, superAdmin, 'vie', auNom(amicale.id), maintenant)).rejects.toThrow(RefusDroit);
		const [reserve] = await base.select().from(profil).where(eq(profil.typePersonne, 'exterieur'));
		await base.update(profil).set({ mursOuverts: JSON.stringify({ vie: 'ecriture', [`comite:${amicale.id}`]: 'ecriture' }) }).where(eq(profil.id, reserve!.id));
		const [ext] = await base.insert(personne).values({ email: 'ext@exemple.fr', prenom: 'Ext', nom: 'Test', profilId: reserve!.id, statut: 'operationnel' }).returning();
		await nommer(ext!.id, 'Rapporteur de comité', { type: 'comite', id: amicale.id });
		await expect(publier(base, base.photos, acteur(ext!.id), 'vie', message(), maintenant)).resolves.toBeGreaterThan(0);
		await expect(publier(base, base.photos, acteur(ext!.id), 'vie', auNom(amicale.id), maintenant)).rejects.toThrow(RefusDroit);
		await base.update(comite).set({ dissousLe: '2026-10-01' }).where(eq(comite.id, amicale.id));
		await expect(publier(base, base.photos, acteur(rapporteur), 'vie', auNom(amicale.id), maintenant)).rejects.toThrow(RefusDroit);
		expect((await base.select().from(publication)).map((p) => p.comiteId)).toEqual([null]);
	});

	it('seulement dans Vie du centre ; un comité mal désigné est refusé', async () => {
		const { base, rapporteur, chef, nommer, amicale, affecter, e1 } = await jeuComite();
		await affecter(rapporteur, e1.id);
		await nommer(chef, 'Rapporteur de comité', { type: 'comite', id: amicale.id });
		for (const [qui, cle] of [[rapporteur, `equipe:${e1.id}`], [rapporteur, `comite:${amicale.id}`], [chef, 'centre']] as const)
			await expect(publier(base, base.photos, acteur(qui), cle, auNom(amicale.id), maintenant), cle).rejects.toThrow('Publication au nom d’un comité réservée à Vie du centre');
		for (const comiteId of [0, -1, 1.5, '1']) await expect(publier(base, base.photos, acteur(rapporteur), 'vie', { ...message(), comiteId: comiteId as never }, maintenant)).rejects.toThrow(DonneeInvalide);
		await expect(publier(base, base.photos, acteur(rapporteur), 'vie', auNom(9999), maintenant)).rejects.toThrow(RefusDroit);
	});

	it('le mur et la publication seule portent le nom et l’icône du comité, sans requête de plus ; la signature reste après la fin du rôle et la dissolution', async () => {
		const { base, rapporteur, agent, amicale } = await jeuComite();
		const id = await publier(base, base.photos, acteur(rapporteur), 'vie', auNom(amicale.id), maintenant);
		await publier(base, base.photos, acteur(rapporteur), 'vie', message('De moi'), maintenant);
		const avant = base.requetes;
		const { publications } = await lireMur(base, acteur(agent), 'vie', {}, maintenant);
		expect(base.requetes - avant).toBe(3);
		expect(publications.map((p) => [p.texte, p.comite])).toEqual([
			['De moi', null],
			['Repas de Sainte-Barbe', { nom: 'Amicale', icone: 'coeur' }]
		]);
		expect(publications[1]!.auteur).toMatchObject({ prenom: 'Rapporteur', nom: 'Test' });
		await base.update(attribution).set({ fin: '2026-10-01' }).where(eq(attribution.personneId, rapporteur));
		await base.update(comite).set({ dissousLe: '2026-10-01', icone: 'banc' }).where(eq(comite.id, amicale.id));
		expect((await lirePublication(base, acteur(agent), id, maintenant)).publication.comite).toEqual({ nom: 'Amicale', icone: 'banc' });
	});

	it('un événement au nom du comité garde sa convocation et ses réponses', async () => {
		const { base, rapporteur, agent, amicale } = await jeuComite();
		const id = await publier(base, base.photos, acteur(rapporteur), 'vie', { type: 'evenement', texte: 'Repas de Sainte-Barbe', comiteId: amicale.id, evenement: { debut: '2026-12-05T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		const { publication: vue } = await lirePublication(base, acteur(agent), id, maintenant);
		expect(vue.comite).toEqual({ nom: 'Amicale', icone: 'coeur' });
		expect(vue.evenement).toMatchObject({ convoques: 'tous', convoque: true, moment: 'avenir' });
	});

	it('modifier reste à l’auteur, sans changer le comité', async () => {
		const { base, rapporteur, amicale } = await jeuComite();
		const id = await publier(base, base.photos, acteur(rapporteur), 'vie', auNom(amicale.id), maintenant);
		await modifierPublication(base, acteur(rapporteur), id, { texte: 'Repas reporté' }, maintenant);
		expect((await base.select().from(publication).where(eq(publication.id, id)))[0]).toMatchObject({ texte: 'Repas reporté', comiteId: amicale.id });
	});
});

describe('PDF des publications', () => {
	const fichierPdf = (taille = 2000) => {
		const octets = new Uint8Array(taille);
		octets.set(new TextEncoder().encode('%PDF-1.7\n'));
		return octets;
	};
	const note = (plus: object = {}) => ({ nom: 'Note de service.pdf', donnees: fichierPdf(), pages: 3, apercu: jpeg(500), ...plus });

	it('écrit le PDF et son aperçu dans la base des photos, puis la publication ; l’aperçu n’est pas une photo de la publication', async () => {
		const { base, agent } = await jeu();
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [webp()], pdf: note() }, maintenant);
		const [lien] = await base.select().from(pdfPublication).where(eq(pdfPublication.publicationId, id));
		const [octets] = await base.photos.select().from(pdfOctets);
		expect(lien).toEqual({ publicationId: id, pdfId: octets!.id, apercuId: expect.any(Number), nom: 'Note de service', pages: 3, taille: 2000 });
		expect(octets).toMatchObject({ taille: 2668, creeLe: maintenant });
		expect(octetsDe((await base.photos.select(fichierLu(pdfOctets)).from(pdfOctets))[0]!)).toEqual(fichierPdf());
		const photos = await base.photos.select().from(photoOctets).orderBy(photoOctets.id);
		expect(photos.map((p) => [p.id === lien!.apercuId, p.taille])).toEqual([
			[false, 136],
			[true, 668]
		]);
		expect(await base.select().from(photoPublication)).toHaveLength(1);
		const [ligne] = await base.select().from(journal).where(eq(journal.action, 'publier'));
		expect(JSON.parse(ligne!.details!)).toMatchObject({ photos: 1, pdf: true });
		// Sans aperçu (navigateur sans pdf.js, ou PDF protégé) : ni aperçu ni pages.
		const sans = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), pdf: { nom: 'scan.pdf', donnees: fichierPdf(10) } }, maintenant);
		expect((await base.select().from(pdfPublication).where(eq(pdfPublication.publicationId, sans)))[0]).toMatchObject({ apercuId: null, pages: null, nom: 'scan', taille: 10 });
	});

	it('refuse un faux PDF, un PDF trop lourd ou plusieurs, sans rien écrire', async () => {
		const { base, agent } = await jeu();
		const avec = (pdf: unknown) => publier(base, base.photos, acteur(agent), 'vie', { ...message(), pdf: pdf as never }, maintenant);
		await expect(avec(note({ donnees: jpeg().donnees }))).rejects.toThrow('PDF seulement');
		await expect(avec(note({ donnees: fichierPdf(TAILLE_PDF_MAX + 1) }))).rejects.toThrow('PDF trop lourd');
		await expect(avec([note(), note()])).rejects.toThrow('Un seul PDF');
		expect(await base.photos.select().from(pdfOctets)).toEqual([]);
		expect(await base.select().from(publication)).toEqual([]);
	});

	it('mur non autorisé : refusé avant toute écriture', async () => {
		const { base, agent } = await jeu();
		await expect(publier(base, base.photos, acteur(agent), 'centre', { ...message(), pdf: note() }, maintenant)).rejects.toThrow(RefusDroit);
		expect(await base.photos.select().from(pdfOctets)).toEqual([]);
	});

	it('échec de l’écriture de la publication : PDF, aperçu et photos sont effacés', async () => {
		const { base, agent } = await jeu();
		await base.run(sql`create trigger panne before insert on publication begin select raise(abort, 'panne de la base'); end`);
		await expect(publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [jpeg()], pdf: note() }, maintenant)).rejects.toThrow('panne de la base');
		expect(await base.photos.select().from(pdfOctets)).toEqual([]);
		expect(await base.photos.select().from(photoOctets)).toEqual([]);
	});

	it('sur le mur : nom, pages, poids et aperçu, sans requête de plus', async () => {
		const { base, agent } = await jeu();
		await publier(base, base.photos, acteur(agent), 'vie', message('Sans PDF'), maintenant);
		const avant = base.requetes;
		await lireMur(base, acteur(agent), 'vie', {}, maintenant);
		const sansPdf = base.requetes - avant;
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), pdf: note() }, maintenant);
		const apres = base.requetes;
		const { publications } = await lireMur(base, acteur(agent), 'vie', {}, maintenant);
		expect(base.requetes - apres).toBe(sansPdf);
		expect(publications.find((p) => p.id === id)!.pdf).toEqual({ nom: 'Note de service', pages: 3, taille: 2000, apercu: true });
		expect(publications.find((p) => p.id !== id)!.pdf).toBeNull();
		expect((await lirePublication(base, acteur(agent), id, maintenant)).publication.pdf).toMatchObject({ nom: 'Note de service' });
	});

	it('le PDF et son aperçu, à qui lit le mur seulement', async () => {
		const { base, agent, chef, affecter, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, { ...message(), pdf: note() }, maintenant);
		await expect(pdfDePublication(base, base.photos, acteur(agent), id, aujourdhui)).rejects.toThrow(RefusDroit);
		await expect(apercuPdf(base, base.photos, acteur(agent), id, aujourdhui)).rejects.toThrow(RefusDroit);
		await affecter(agent, e1.id);
		expect(await pdfDePublication(base, base.photos, acteur(agent), id, aujourdhui)).toEqual({ nom: 'Note de service', donnees: fichierPdf() });
		expect(await apercuPdf(base, base.photos, acteur(agent), id, aujourdhui)).toEqual(jpeg(500));
		const sans = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, { ...message(), pdf: { nom: 'scan', donnees: fichierPdf() } }, maintenant);
		await expect(apercuPdf(base, base.photos, acteur(agent), sans, aujourdhui)).rejects.toThrow('PDF inconnu');
		const rien = await publier(base, base.photos, acteur(chef), `equipe:${e1.id}`, message(), maintenant);
		await expect(pdfDePublication(base, base.photos, acteur(agent), rien, aujourdhui)).rejects.toThrow('PDF inconnu');
		await expect(pdfDePublication(base, base.photos, acteur(agent), 9999, aujourdhui)).rejects.toThrow(DonneeInvalide);
	});

	it('supprimer la publication efface le PDF et son aperçu, sans requête de plus', async () => {
		const { base, agent } = await jeu();
		const gardee = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), pdf: note({ nom: 'Gardée' }) }, maintenant);
		const id = await publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [webp()], pdf: note() }, maintenant);
		const avant = base.requetes;
		await supprimerPublication(base, base.photos, acteur(agent), id, maintenant);
		expect(base.requetes - avant).toBeLessThanOrEqual(4);
		const [restante] = await base.select().from(pdfPublication);
		expect(restante!.publicationId).toBe(gardee);
		expect((await base.photos.select().from(pdfOctets)).map((o) => o.id)).toEqual([restante!.pdfId]);
		expect((await base.photos.select().from(photoOctets)).map((o) => o.id)).toEqual([restante!.apercuId]);
	});

	it('la conservation de nuit efface aussi le PDF et son aperçu', async () => {
		const { base, chef } = await jeu();
		const id = await publier(base, base.photos, acteur(chef), 'centre', { ...message(), pdf: note() }, maintenant);
		await base.update(publication).set({ creeLe: '2024-09-01T10:00' }).where(eq(publication.id, id));
		expect(await effacerVieillesPublications(base, base.photos, '2024-11-07')).toBe(1);
		expect(await base.photos.select().from(pdfOctets)).toEqual([]);
		expect(await base.photos.select().from(photoOctets)).toEqual([]);
	});

	it('la jauge compte les PDF avec les photos, toujours en une requête', async () => {
		const { base, agent } = await jeu();
		await publier(base, base.photos, acteur(agent), 'vie', { ...message(), photos: [webp()], pdf: note() }, maintenant);
		const avant = base.requetes;
		// La place en base : le texte base64 de chaque fichier.
		expect((await remplissagePhotos(base.photos)).octets).toBe(136 + 668 + 2668);
		expect(base.requetes - avant).toBe(1);
	});
});
