import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { clotureParDefaut, maintenantParis, septJoursPlusTard } from '#lib/aujourdhui.ts';
import { attribution, comite, pdfPublication, photoPublication, publication, responsabilite, TAILLE_PDF_MAX } from '@gyro-caserne/socle';
import { jpeg, locaux, pdf, preparer, requeteFormulaire } from '../de-test.ts';
import { TAILLE_PDF_MAX as PLAFOND_NAVIGATEUR } from '#lib/murs/fichiers.ts';
import { actions, load } from './+page.server';

const champsDates = (): [string, string][] => {
	const m = maintenantParis();
	return [
		['ouverture', m.slice(0, 16)],
		['cloture', septJoursPlusTard(m)]
	];
};
const demain = () => `${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}T19:30`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const charger = (locals: unknown, recherche = '') => (load as any)({ locals, url: new URL(`http://x/echanges/publier${recherche}`) });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const envoyer = async (locals: unknown, request: Request) => (actions.publier as any)({ locals, params: {}, url: new URL('http://x/echanges/publier'), request });
const agir = async (locals: unknown, corps: [string, string | File][]) => envoyer(locals, await requeteFormulaire(corps));
// Une action qui réussit redirige : on rend la redirection pour la vérifier.
const reussir = async (locals: unknown, corps: [string, string | File][]) => {
	try {
		await agir(locals, corps);
	} catch (r) {
		return r as { status: number; location: string };
	}
	throw new Error('pas de redirection');
};

describe('page Publier', () => {
	it('demande la connexion', async () => {
		await expect(charger({ acteur: null })).rejects.toMatchObject({ status: 303, location: '/connexion' });
		const { base } = await preparer();
		await expect(agir({ base, acteur: null }, [])).rejects.toMatchObject({ status: 303, location: '/connexion' });
	});

	it('une mention choisie dans les suggestions s’écrit par identifiant ; refusée, elle le dit sur le champ du texte', async () => {
		const { base, alice, bruno, e2 } = await preparer();
		const r = await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'Merci @Bruno Test !'], ['mentions', JSON.stringify([{ id: bruno.id, nom: 'Bruno Test' }])]]);
		expect(r.status).toBe(303);
		expect((await base.select().from(publication))[0]!.texte).toBe(`Merci @[Bruno Test](${bruno.id}) !`);
		const refus = await agir(locaux(base, bruno), [['mur', `equipe:${e2.id}`], ['type', 'message'], ['texte', 'Salut @Alice Test'], ['mentions', JSON.stringify([{ id: alice.id, nom: 'Alice Test' }])]]);
		expect(refus).toMatchObject({ status: 400, data: { erreurs: { texte: 'Une personne mentionnée ne voit pas ce mur.' }, valeurs: { texte: 'Salut @Alice Test' } } });
	});

	it('propose seulement les murs où l’on peut publier, avec leur audience', async () => {
		const { base, alice, chef, e1 } = await preparer();
		const data = await charger(locaux(base, alice));
		expect(data.murs.map((m: { cle: string }) => m.cle)).toEqual(['vie', `equipe:${e1.id}`]);
		expect(data.murs[0]).toMatchObject({ nom: 'Vie du centre', type: 'vie', peutModerer: false, audience: 3, icone: 'ballon' });
		expect(data.murs[1]).toMatchObject({ nom: 'Équipe 1', type: 'equipe', audience: 1, numero: 1 });
		expect(data.choisi).toBeNull();
		const duChef = await charger(locaux(base, chef));
		expect(duChef.murs[0]).toMatchObject({ cle: 'centre', peutModerer: true });
		expect(duChef.equipes.map((e: { nom: string }) => e.nom)).toEqual(['Équipe 1', 'Équipe 2', 'Équipe 3', 'Équipe 4']);
	});

	it('?mur= présélectionne un mur proposé ; inconnu ou interdit : aucun', async () => {
		const { base, alice, e1, e2 } = await preparer();
		expect((await charger(locaux(base, alice), `?mur=equipe:${e1.id}`)).choisi).toBe(`equipe:${e1.id}`);
		for (const mur of ['centre', `equipe:${e2.id}`, 'inconnu', '']) expect((await charger(locaux(base, alice), `?mur=${mur}`)).choisi).toBeNull();
	});

	it('?texte= préremplit le texte du mur Vie du centre seulement (lien « Souhaiter »), coupé à 4 000 caractères', async () => {
		const { base, alice, e1 } = await preparer();
		expect((await charger(locaux(base, alice), `?mur=vie&texte=${encodeURIComponent('Joyeux anniversaire Alice !')}`)).texte).toBe('Joyeux anniversaire Alice !');
		expect((await charger(locaux(base, alice), `?mur=vie&texte=${'x'.repeat(5000)}`)).texte).toHaveLength(4000);
		for (const mur of [`?mur=equipe:${e1.id}&`, '?mur=centre&', '?']) expect((await charger(locaux(base, alice), `${mur}texte=Bonjour`)).texte, mur).toBe('');
		expect((await charger(locaux(base, alice))).texte).toBe('');
	});

	it('sondage : ouverture maintenant, clôture préremplie 7 jours plus tard (moins d’un an)', async () => {
		const { base, alice } = await preparer();
		const avant = maintenantParis().slice(0, 16);
		const data = await charger(locaux(base, alice));
		expect(data.ouverture >= avant && data.ouverture <= maintenantParis().slice(0, 16)).toBe(true);
		expect(data.cloture).toBe(septJoursPlusTard(data.ouverture));
		expect(data.cloture).toBe(clotureParDefaut(data.ouverture));
	});
});

describe('publier', () => {
	const derniere = async (base: Awaited<ReturnType<typeof preparer>>['base']) => (await base.select().from(publication).orderBy(publication.id)).at(-1)!;

	it('un message, avec un sondage et des photos : redirige vers la publication sur son mur', async () => {
		const { base, alice, e1 } = await preparer();
		const r = await reussir(locaux(base, alice), [
			['mur', `equipe:${e1.id}`],
			['type', 'message'],
			['texte', 'Petit déjeuner samedi ?'],
			['question', 'Vous venez ?'],
			['reponse', 'Oui'],
			['reponse', 'Non'],
			['reponse', ''],
			...champsDates(),
			['photos', jpeg()],
			['photos', jpeg(2000, 'deux.jpg')],
			['photos', new File([], '')]
		]);
		const p = await derniere(base);
		expect(r).toMatchObject({ status: 303, location: `/echanges/equipe:${e1.id}#publication-${p.id}` });
		expect(p).toMatchObject({ mur: `equipe:${e1.id}`, type: 'message', texte: 'Petit déjeuner samedi ?', sondageQuestion: 'Vous venez ?', sondageReponses: '["Oui","Non"]', sondageCloture: champsDates()[1]![1] });
		expect(await base.select({ id: photoPublication.id }).from(photoPublication).where(eq(photoPublication.publicationId, p.id))).toHaveLength(2);
	});

	it('une annonce avec prise de connaissance (modérateur)', async () => {
		const { base, chef } = await preparer();
		await reussir(locaux(base, chef), [['mur', 'centre'], ['type', 'annonce'], ['texte', 'Exercice'], ['priseDeConnaissance', 'oui']]);
		expect(await derniere(base)).toMatchObject({ mur: 'centre', type: 'annonce', priseDeConnaissance: 1 });
	});

	it('un événement qui convoque des équipes, ou tout le mur', async () => {
		const { base, alice, e1, e2 } = await preparer();
		const debut = demain();
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'evenement'], ['texte', 'Manœuvre'], ['debut', debut], ['lieu', 'Caserne'], ['equipe', String(e1.id)], ['equipe', String(e2.id)]]);
		expect(await derniere(base)).toMatchObject({ type: 'evenement', debut, lieu: 'Caserne', convoques: JSON.stringify([e1.id, e2.id]) });
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'evenement'], ['texte', 'Repas'], ['debut', debut], ['lieu', 'Salle']]);
		expect(await derniere(base)).toMatchObject({ texte: 'Repas', convoques: '"tous"' });
	});

	it('un bravo ; les champs d’événement et la prise de connaissance restés remplis sont ignorés', async () => {
		const { base, alice } = await preparer();
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'bravo'], ['texte', 'Bravo Chloé pour le FDF1 !'], ['debut', demain()], ['lieu', 'X'], ['priseDeConnaissance', 'oui']]);
		expect(await derniere(base)).toMatchObject({ type: 'bravo', debut: null, lieu: null, priseDeConnaissance: 0 });
	});

	it('photo trop lourde : le conseil « sans JavaScript » seulement à qui envoie sans JavaScript', async () => {
		const { base, alice } = await preparer();
		const corps: [string, string | File][] = [['mur', 'vie'], ['type', 'message'], ['texte', 'x'], ['photos', jpeg(200 * 1024 + 1)]];
		const sans = await envoyer(locaux(base, alice), await requeteFormulaire(corps));
		expect(sans.data.erreurs.photos).toBe('Photo trop lourde, 200 Ko au plus. Sans JavaScript, les photos ne sont pas réduites. Réduisez-les avant de les envoyer.');
		const avec = await envoyer(locaux(base, alice), await requeteFormulaire(corps, { 'x-sveltekit-action': 'true' }));
		expect(avec.data.erreurs.photos).toBe('Photo trop lourde, 200 Ko au plus.');
		const lourd = (enTetes: Record<string, string>) => new Request('http://x', { method: 'POST', body: 'x', headers: { ...enTetes, 'content-type': 'multipart/form-data; boundary=a', 'content-length': String(4 * 1024 * 1024) } });
		expect((await envoyer(locaux(base, alice), lourd({}))).data.message).toContain('Sans JavaScript');
		expect((await envoyer(locaux(base, alice), lourd({ 'x-sveltekit-action': 'true' }))).data.message).toBe('Envoi trop lourd, 4 photos de 200 Ko et un PDF de 1 Mo au plus.');
	});

	it('refus affichés sur le formulaire, saisie et mur gardés', async () => {
		const { base, alice } = await preparer();
		const vie = (corps: [string, string | File][]) => agir(locaux(base, alice), [['mur', 'vie'], ...corps]);
		expect(await vie([['type', 'message'], ['texte', '  ']])).toMatchObject({ status: 400, data: { cible: 'publier', erreurs: { texte: 'Écrivez le texte de la publication.' }, valeurs: { mur: 'vie', type: 'message' } } });
		expect(await vie([['type', 'message'], ['texte', 'x'], ['photos', jpeg(200 * 1024 + 1)]])).toMatchObject({
			status: 400,
			data: { erreurs: { photos: expect.stringContaining('200 Ko') }, valeurs: { texte: 'x', mur: 'vie' } }
		});
		expect(await vie([['type', 'message'], ['texte', 'x'], ['photos', new File([new Uint8Array([0x89, 0x50])], 'a.png', { type: 'image/png' })]])).toMatchObject({
			status: 400,
			data: { erreurs: { photos: 'Les photos doivent être en JPEG ou WebP.' } }
		});
		const cinq = Array.from({ length: 5 }, (): [string, File] => ['photos', jpeg()]);
		expect(await vie([['type', 'message'], ['texte', 'x'], ...cinq])).toMatchObject({ status: 400, data: { erreurs: { photos: '4 photos au plus.' } } });
		expect(await vie([['type', 'evenement'], ['texte', 'x'], ['debut', demain()], ['lieu', '']])).toMatchObject({ status: 400, data: { erreurs: { lieu: 'Indiquez le lieu.' } } });
		expect(await vie([['type', 'evenement'], ['texte', 'x'], ['debut', ''], ['lieu', 'Ici']])).toMatchObject({ status: 400, data: { erreurs: { debut: 'Indiquez la date et l’heure.' } } });
		expect(await vie([['type', 'evenement'], ['texte', 'x'], ['debut', '2020-01-01T10:00'], ['lieu', 'Ici']])).toMatchObject({ status: 400, data: { erreurs: { debut: 'Cet événement est déjà passé.' } } });
		expect(await agir(locaux(base, alice), [['type', 'message'], ['texte', 'x']])).toMatchObject({ status: 400, data: { erreurs: { mur: 'Choisissez où publier.' } } });
		expect(await agir(locaux(base, alice), [['mur', 'centre'], ['type', 'message'], ['texte', 'x']])).toMatchObject({ status: 403, data: { cible: 'publier', message: 'Vous ne pouvez pas publier sur ce mur.', valeurs: { mur: 'centre' } } });
		expect(await base.select().from(publication)).toHaveLength(0);
	});

	it('une annonce pour tout publieur ; la prise de connaissance, refusée hors modération avec un message clair', async () => {
		const { base, alice } = await preparer();
		expect(await agir(locaux(base, alice), [['mur', 'vie'], ['type', 'annonce'], ['texte', 'x'], ['priseDeConnaissance', 'oui']])).toMatchObject({
			status: 403,
			data: {
				message: 'Seuls les modérateurs du mur demandent une prise de connaissance.',
				erreurs: { priseDeConnaissance: 'Seuls les modérateurs du mur demandent une prise de connaissance.' },
				valeurs: { type: 'annonce', priseDeConnaissance: true }
			}
		});
		expect(await base.select().from(publication)).toHaveLength(0);
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'annonce'], ['texte', 'À lire']]);
		expect(await derniere(base)).toMatchObject({ type: 'annonce', priseDeConnaissance: 0 });
	});

	it('chaque refus du sondage a son message, sur son champ : question et réponses, ouverture, clôture', async () => {
		const { base, alice } = await preparer();
		const m = maintenantParis().slice(0, 16);
		const sondage = (dates: [string, string][], autre: [string, string][] = [['type', 'message']]) =>
			agir(locaux(base, alice), [['mur', 'vie'], ...autre, ['texte', 'x'], ['question', 'Q'], ['reponse', 'Oui'], ['reponse', 'Non'], ...dates]);
		// Chaque erreur de date sur sa date ; l'ordre des dates (et les dates manquantes) sur la clôture.
		const cas: [[string, string][], 'ouverture' | 'cloture', string, [string, string][]?][] = [
			[[], 'cloture', 'Indiquez les dates d’ouverture et de clôture du sondage.'],
			[[['ouverture', m], ['cloture', '']], 'cloture', 'Indiquez les dates d’ouverture et de clôture du sondage.'],
			[[['ouverture', 'demain'], ['cloture', septJoursPlusTard(m)]], 'ouverture', 'Indiquez une date et une heure d’ouverture valides.'],
			[[['ouverture', m], ['cloture', '2026-11-01T25:00']], 'cloture', 'Indiquez une date et une heure de clôture valides.'],
			[[['ouverture', m], ['cloture', m]], 'cloture', 'Le sondage doit se clore après son ouverture.'],
			[[['ouverture', '2020-01-01T10:00'], ['cloture', '2020-01-02T10:00']], 'cloture', 'Cette date de clôture est déjà passée. Choisissez-en une à venir.'],
			[[['ouverture', m], ['cloture', `${Number(m.slice(0, 4)) + 2}${m.slice(4)}`]], 'cloture', 'Le sondage ne peut pas durer plus d’un an.'],
			[[['ouverture', m], ['cloture', septJoursPlusTard(demain())]], 'cloture', 'Le sondage doit se clore au plus tard au début de l’événement.', [['type', 'evenement'], ['debut', demain()], ['lieu', 'Ici']]]
		];
		for (const [dates, champ, message, autre] of cas) {
			const r = await sondage(dates, autre);
			expect(r, message).toMatchObject({ status: 400, data: { erreurs: { [champ]: message } } });
			expect(Object.keys(r.data.erreurs), message).toEqual([champ]);
		}
		const vie = (corps: [string, string][]) => agir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'x'], ...champsDates(), ...corps]);
		expect(await vie([['question', 'Q'], ['reponse', 'Oui']])).toMatchObject({ status: 400, data: { erreurs: { sondage: 'Proposez de 2 à 10 réponses.' } } });
		expect(await vie([['reponse', 'Oui'], ['reponse', 'Non']])).toMatchObject({ status: 400, data: { erreurs: { sondage: 'Indiquez la question du sondage.' } } });
		expect(await vie([['question', 'q'.repeat(201)], ['reponse', 'Oui'], ['reponse', 'Non']])).toMatchObject({ status: 400, data: { erreurs: { sondage: 'La question ne peut pas dépasser 200 caractères.' } } });
		expect(await vie([['question', 'Q'], ['reponse', 'r'.repeat(101)], ['reponse', 'Non']])).toMatchObject({ status: 400, data: { erreurs: { sondage: 'Une réponse ne peut pas dépasser 100 caractères.' } } });
		expect(await base.select().from(publication)).toHaveLength(0);
	});

	it('« Plusieurs réponses possibles » coché : le sondage l’enregistre ; sinon, une seule', async () => {
		const { base, alice } = await preparer();
		const sondage = (plus: [string, string][]) => reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'Dates'], ['question', 'Quand ?'], ['reponse', 'Lundi'], ['reponse', 'Mardi'], ...champsDates(), ...plus]);
		await sondage([['plusieurs', 'oui']]);
		expect(await derniere(base)).toMatchObject({ sondagePlusieurs: 1, sondageNominatif: 0 });
		await sondage([]);
		expect(await derniere(base)).toMatchObject({ sondagePlusieurs: 0 });
		await sondage([['nominatif', 'oui']]);
		expect(await derniere(base)).toMatchObject({ sondageNominatif: 1 });
	});

	it('sans sondage, les dates préremplies sont ignorées', async () => {
		const { base, alice } = await preparer();
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'x'], ...champsDates(), ['reponse', ''], ['question', ' ']]);
		expect(await derniere(base)).toMatchObject({ sondageQuestion: null, sondageOuverture: null });
	});
});

describe('taille des envois', () => {
	it('refuse avant lecture un envoi sans longueur ou de plus de 0,9 Mo', async () => {
		const { base, alice } = await preparer();
		const sansLongueur = new Request('http://x', { method: 'POST', body: new URLSearchParams({ mur: 'vie', type: 'message', texte: 'x' }) });
		sansLongueur.headers.delete('content-length');
		expect(await envoyer(locaux(base, alice), sansLongueur)).toMatchObject({ status: 413, data: { cible: 'publier', message: expect.stringContaining('trop lourd') } });
		const enorme = new Request('http://x', { method: 'POST', body: 'x', headers: { 'content-type': 'multipart/form-data; boundary=a', 'content-length': String(50 * 1024 * 1024) } });
		expect(await envoyer(locaux(base, alice), enorme)).toMatchObject({ status: 413 });
		expect(await base.select().from(publication)).toHaveLength(0);
	});

	it('refuse en 413 un envoi au-delà de 4 photos de 200 Ko, un PDF avec son aperçu et 100 Ko pour le reste', async () => {
		const { base, alice } = await preparer();
		const longueur = (n: number) => new Request('http://x', { method: 'POST', body: 'x', headers: { 'content-type': 'multipart/form-data; boundary=a', 'content-length': String(n) } });
		expect(await envoyer(locaux(base, alice), longueur(5 * 200 * 1024 + TAILLE_PDF_MAX + 100 * 1024 + 1))).toMatchObject({ status: 413, data: { message: expect.stringContaining('4 photos de 200 Ko et un PDF de 1 Mo') } });
	});

	it('accepte 4 photos de 200 Ko, un PDF de 1 Mo avec son aperçu, et le texte', async () => {
		const { base, alice } = await preparer();
		const photos = Array.from({ length: 4 }, (_, i): [string, File] => ['photos', jpeg(200 * 1024, `p${i}.jpg`)]);
		const r = await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'x'.repeat(4000)], ...photos, ['pdf', pdf(TAILLE_PDF_MAX)], ['pdfApercu', jpeg(200 * 1024, 'apercu.jpg')], ['pdfPages', '12']]);
		expect(r.status).toBe(303);
		expect(await base.select({ taille: pdfPublication.taille, pages: pdfPublication.pages }).from(pdfPublication)).toEqual([{ taille: TAILLE_PDF_MAX, pages: 12 }]);
	});

	it('accepte 4 photos de 200 Ko et le texte', async () => {
		const { base, alice } = await preparer();
		const photos = Array.from({ length: 4 }, (_, i): [string, File] => ['photos', jpeg(200 * 1024, `p${i}.jpg`)]);
		const r = await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'x'.repeat(4000)], ['question', 'q'.repeat(200)], ['reponse', 'r'.repeat(100)], ['reponse', 'r'.repeat(100)], ...champsDates(), ...photos]);
		expect(r.status).toBe(303);
	});
});

describe('publier au nom d’un comité', () => {
	// Alice, rapporteur de l'Amicale ; Bruno, simple agent.
	async function avecRapporteur() {
		const j = await preparer();
		const [amicale] = await j.base.select().from(comite).where(eq(comite.nom, 'Amicale'));
		const [r] = await j.base.select().from(responsabilite).where(eq(responsabilite.nom, 'Rapporteur de comité'));
		await j.base.insert(attribution).values({ personneId: j.alice.id, responsabiliteId: r!.id, perimetreType: 'comite', perimetreId: amicale!.id, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		return { ...j, amicale: amicale! };
	}

	it('la page propose le comité au rapporteur en fonction seulement', async () => {
		const { base, alice, bruno, chef, amicale } = await avecRapporteur();
		expect((await charger(locaux(base, alice))).auNomDe).toEqual([{ id: amicale.id, nom: 'Amicale' }]);
		expect((await charger(locaux(base, bruno))).auNomDe).toEqual([]);
		expect((await charger(locaux(base, chef))).auNomDe).toEqual([]);
		await base.update(comite).set({ dissousLe: '2026-10-01' }).where(eq(comite.id, amicale.id));
		expect((await charger(locaux(base, alice))).auNomDe).toEqual([]);
	});

	it('« Moi » ou le comité ; refus sur un autre mur et pour qui n’est pas rapporteur, sur le choix', async () => {
		const { base, alice, bruno, e1, amicale } = await avecRapporteur();
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'Repas de Sainte-Barbe'], ['auNomDe', String(amicale.id)]]);
		await reussir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'De moi'], ['auNomDe', '']]);
		expect((await base.select().from(publication).orderBy(publication.id)).map((p) => [p.texte, p.comiteId])).toEqual([
			['Repas de Sainte-Barbe', amicale.id],
			['De moi', null]
		]);
		expect(await agir(locaux(base, alice), [['mur', `equipe:${e1.id}`], ['type', 'message'], ['texte', 'x'], ['auNomDe', String(amicale.id)]])).toMatchObject({
			status: 400,
			data: { erreurs: { auNomDe: 'On ne publie au nom d’un comité que dans Vie du centre.' }, valeurs: { auNomDe: String(amicale.id) } }
		});
		expect(await agir(locaux(base, alice), [['mur', 'vie'], ['type', 'message'], ['texte', 'x'], ['auNomDe', 'abc']])).toMatchObject({ status: 400, data: { erreurs: { auNomDe: 'Choisissez au nom de qui publier.' } } });
		expect(await agir(locaux(base, bruno), [['mur', 'vie'], ['type', 'message'], ['texte', 'x'], ['auNomDe', String(amicale.id)]])).toMatchObject({
			status: 403,
			data: { message: 'Seul le rapporteur du comité publie en son nom.', erreurs: { auNomDe: 'Seul le rapporteur du comité publie en son nom.' } }
		});
	});
});

describe('PDF', () => {
	const champs = (...fichiers: [string, string | File][]): [string, string | File][] => [['mur', 'vie'], ['type', 'message'], ['texte', 'Note'], ...fichiers];

	it('avec JavaScript : le PDF, son aperçu et ses pages, à côté des photos', async () => {
		const { base, alice } = await preparer();
		const r = await reussir(locaux(base, alice), champs(['photos', jpeg()], ['pdf', pdf(1500)], ['pdfApercu', jpeg(800, 'apercu.jpg')], ['pdfPages', '3']));
		expect(r.status).toBe(303);
		const [lien] = await base.select().from(pdfPublication);
		expect(lien).toMatchObject({ nom: 'Note de service', pages: 3, taille: 1500, apercuId: expect.any(Number) });
		expect(await base.select().from(photoPublication)).toHaveLength(1);
	});

	it('sans JavaScript : le PDF arrive avec les photos, il part sans aperçu', async () => {
		const { base, alice } = await preparer();
		const r = await reussir(locaux(base, alice), champs(['photos', pdf(300 * 1024, 'Compte rendu.pdf')], ['photos', jpeg()]));
		expect(r.status).toBe(303);
		expect(await base.select().from(pdfPublication)).toMatchObject([{ nom: 'Compte rendu', pages: null, apercuId: null, taille: 300 * 1024 }]);
		expect(await base.select().from(photoPublication)).toHaveLength(1);
	});

	it('le navigateur a le même plafond que le socle', () => {
		expect(PLAFOND_NAVIGATEUR).toBe(TAILLE_PDF_MAX);
	});

	it('refus sur le champ des photos : Word, deux PDF, plus de 1 Mo, faux PDF', async () => {
		const { base, alice } = await preparer();
		const refus = async (...fichiers: [string, string | File][]) => (await agir(locaux(base, alice), champs(...fichiers))).data.erreurs.photos;
		expect(await refus(['photos', new File([new Uint8Array([0x50, 0x4b, 3, 4])], 'note.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })])).toBe('Enregistrez-le d’abord en PDF.');
		expect(await refus(['photos', new File([new Uint8Array([0xd0, 0xcf])], 'note.doc', { type: '' })])).toBe('Enregistrez-le d’abord en PDF.');
		expect(await refus(['pdf', pdf()], ['photos', pdf()])).toBe('Un seul PDF par publication.');
		expect(await refus(['photos', pdf(TAILLE_PDF_MAX + 1)])).toBe('Ce PDF dépasse 1 Mo.');
		expect(await refus(['pdf', new File([jpeg().slice()], 'faux.pdf', { type: 'application/pdf' })])).toBe('Ce fichier n’est pas un PDF valide.');
		expect(await refus(['pdf', pdf()], ['pdfPages', 'abc'])).toBe('Ce fichier n’est pas un PDF valide.');
		expect(await base.select().from(publication)).toHaveLength(0);
	});
});
