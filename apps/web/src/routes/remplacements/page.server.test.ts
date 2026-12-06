import { describe, expect, it } from 'vitest';
import centre from '$centre';
import { demanderRemplacement, enregistrerManoeuvre, pourDemander } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { actions, load } from './+page.server';
import { actions as actionsDetail, load as detail } from './[id]/+page.server';
import { actions as actionsDemander, load as demander } from './demander/+page.server';
import { load as manoeuvre } from './manoeuvre/+page.server';
import { actions as actionsCourt, load as court } from './court/+page.server';
import { actions as actionsCreneau, load as creneau } from './creneau/+page.server';
import { charger, envoyer, locaux, preparer } from './de-test.ts';

// La première nuit libre d'Alice.
async function premiereNuit(jeu: Awaited<ReturnType<typeof preparer>>) {
	const { semaines } = await pourDemander(jeu.base, jeu.alice, maintenantParis(), centre.astreinte);
	return semaines.flatMap((s) => s.tranches).find((t) => t.etat === 'libre')!;
}

describe('/remplacements', () => {
	it('Alice demande depuis l’écran ; Bruno la voit « Pour moi » et l’accepte ; la page de la demande le dit', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const page = await charger(demander, locaux(jeu.base, jeu.alice), '/remplacements/demander?gardes');
		expect(page).toMatchObject({ choix: false, mode: 'remplacement', etape: 'quand' });
		expect(page.semaines.length).toBeGreaterThan(0);
		const p = encodeURIComponent(`${nuit.debut}|${nuit.fin}`);
		const verifier = await charger(demander, locaux(jeu.base, jeu.alice), `/remplacements/demander?p=${p}&pour=tous&etape=verifier`);
		expect(verifier).toMatchObject({ etape: 'verifier', pour: 'tous', choisies: [{ debut: nuit.debut, fin: nuit.fin }], message: null });
		expect(verifier.candidats.map((c: { prenom: string }) => c.prenom)).toContain('Bruno');
		await expect(envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['periode', `${nuit.debut}|${nuit.fin}`], ['pour', 'tous'], ['mot', 'Mariage']])).rejects.toMatchObject({ status: 303, location: expect.stringMatching(/^\/remplacements\/\d+\?envoyee$/) });

		const pourBruno = await charger(load, locaux(jeu.base, jeu.bruno));
		expect(pourBruno.onglet).toBe('pour-moi');
		expect(pourBruno.pourMoi).toHaveLength(1);
		const id = pourBruno.pourMoi[0].id;
		expect(await envoyer(actions, 'accepter', locaux(jeu.base, jeu.bruno), [['id', String(id)]])).toEqual({ succes: expect.stringContaining('C’est conclu') });
		expect(await envoyer(actions, 'accepter', locaux(jeu.base, jeu.chef), [['id', String(id)]])).toMatchObject({ status: 400 });

		const vue = await charger(detail, locaux(jeu.base, jeu.alice), `/remplacements/${id}`, { id: String(id) });
		expect(vue.demande).toMatchObject({ etat: 'conclue', mot: 'Mariage', remplacant: { prenom: 'Bruno' } });
		const miennes = await charger(load, locaux(jeu.base, jeu.alice), '/remplacements?onglet=miennes');
		expect(miennes.miennes.map((v: { id: number }) => v.id)).toEqual([id]);
		// Il ne remplace plus et la demande n'attend pas de lui : sa page ne lui est plus ouverte.
		await expect(envoyer(actionsDetail, 'desister', locaux(jeu.base, jeu.bruno), [['id', String(id)]], { id: String(id) })).rejects.toMatchObject({ status: 303, location: '/remplacements?fait=desister' });
	});

	it('une partie : Bruno prend le début de la nuit depuis la page de la demande ; la demande montre ce qui reste', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['periode', `${nuit.debut}|${nuit.fin}`], ['pour', 'tous']]).catch(() => null);
		const { pourMoi } = await charger(load, locaux(jeu.base, jeu.bruno));
		const id = String(pourMoi[0].id);
		const plusTard = (m: string, h: number) => new Date(Date.parse(`${m}:00Z`) + h * 3_600_000).toISOString().slice(0, 16);
		const fin = plusTard(nuit.debut, 2);
		expect(await envoyer(actionsDetail, 'prendrePartie', locaux(jeu.base, jeu.bruno), [['id', id], ['debut', nuit.debut], ['fin', fin]], { id })).toEqual({ succes: expect.stringMatching(/^Partie prise\./) });
		expect(await envoyer(actionsDetail, 'prendrePartie', locaux(jeu.base, jeu.chef), [['id', id], ['debut', nuit.debut], ['fin', fin]], { id })).toMatchObject({ status: 400, data: { message: 'Choisissez des heures encore à pourvoir, dans une seule période.' } });
		const vue = await charger(detail, locaux(jeu.base, jeu.alice), `/remplacements/${id}`, { id });
		expect(vue.demande.partage).toMatchObject({ demandees: [{ debut: nuit.debut, fin: nuit.fin }], reste: [{ debut: fin, fin: nuit.fin }], parties: [{ prenom: 'Bruno' }] });
	});

	it('refuser depuis la page de la demande, qui ne regarde alors plus l’agent : retour à la liste, avec le résultat', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['periode', `${nuit.debut}|${nuit.fin}`], ['pour', 'tous']]).catch(() => null);
		const { pourMoi } = await charger(load, locaux(jeu.base, jeu.bruno));
		const id = String(pourMoi[0].id);
		await expect(envoyer(actionsDetail, 'refuser', locaux(jeu.base, jeu.bruno), [['id', id]], { id })).rejects.toMatchObject({ status: 303, location: '/remplacements?fait=refuser' });
		await expect(charger(detail, locaux(jeu.base, jeu.bruno), `/remplacements/${id}`, { id })).rejects.toMatchObject({ status: 403 });
		expect((await charger(load, locaux(jeu.base, jeu.bruno), '/remplacements?fait=refuser')).fait).toBe('Demande refusée.');
		expect((await charger(load, locaux(jeu.base, jeu.bruno), '/remplacements?fait=inconnu')).fait).toBeNull();
	});

	it('annuler depuis la page de la demande : on y reste, le valideur la voit toujours', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['periode', `${nuit.debut}|${nuit.fin}`], ['pour', 'tous']]).catch(() => null);
		const { pourMoi } = await charger(load, locaux(jeu.base, jeu.bruno));
		const id = String(pourMoi[0].id);
		expect(await envoyer(actionsDetail, 'annuler', locaux(jeu.base, jeu.chef), [['id', id]], { id })).toEqual({ succes: 'Demande annulée.' });
		expect((await charger(detail, locaux(jeu.base, jeu.chef), `/remplacements/${id}`, { id })).demande.etat).toBe('annulee');
	});

	it('des collègues cochés : gardés dans l’adresse, le raccourci des aptitudes reste à « À qui ? », l’envoi va aux seuls cochés', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const p = encodeURIComponent(`${nuit.debut}|${nuit.fin}`);
		const l = locaux(jeu.base, jeu.alice);
		const qui = await charger(demander, l, `/remplacements/demander?p=${p}&etape=qui`);
		const ids = qui.candidats.map((c: { id: number }) => c.id);
		expect(ids.length).toBeGreaterThanOrEqual(2);
		const deux = await charger(demander, l, `/remplacements/demander?p=${p}&pour=${ids[0]}&pour=${ids[1]}&etape=verifier`);
		expect(deux).toMatchObject({ etape: 'verifier', pour: null, message: null });
		expect(deux.choisis.map((c: { id: number }) => c.id)).toEqual(ids.slice(0, 2));
		// Le raccourci : ceux à qui rien ne manque (ici, personne n'a d'aptitude contrôlée), l'étape « À qui ? » gardée.
		const aptes = await charger(demander, l, `/remplacements/demander?p=${p}&pour=tous&cocher=aptes&etape=verifier`);
		expect(aptes).toMatchObject({ etape: 'qui', pour: null });
		expect(aptes.choisis.map((c: { id: number }) => c.id)).toEqual(ids);
		const envoi = await envoyer(actionsDemander, 'default', l, [['periode', `${nuit.debut}|${nuit.fin}`], ['pour', String(ids[0])], ['pour', String(ids[1])]]).catch((r: { location: string }) => r);
		const id = Number(/\/remplacements\/(\d+)/.exec(envoi.location)![1]);
		const vue = await charger(detail, l, `/remplacements/${id}`, { id: String(id) });
		expect(vue.demande).toMatchObject({ ouverte: false, cible: null, gestes: { ouvrir: true } });
		expect(vue.demande.choisis.map((c: { id: number }) => c.id)).toEqual(ids.slice(0, 2));
		expect(vue).toMatchObject({ refuses: [], disponibles: [] });
		expect(await envoyer(actionsDetail, 'ouvrir', l, [['id', String(id)]], { id: String(id) })).toEqual({ succes: 'Demande ouverte à tous les disponibles.' });
	});

	it('créneau, à des collègues cochés ; un collègue fabriqué est refusé', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const decale = (m: string, h: number) => new Date(Date.parse(`${m}:00Z`) + h * 3_600_000).toISOString().slice(0, 16);
		const [debut, fin] = [decale(nuit.debut, 1), decale(nuit.debut, 3)];
		const l = locaux(jeu.base, jeu.alice);
		const qui = await charger(creneau, l, `/remplacements/creneau?debut=${debut}&fin=${fin}&etape=qui`);
		const ids = qui.candidats.map((c: { id: number }) => String(c.id));
		const verifier = await charger(creneau, l, `/remplacements/creneau?debut=${debut}&fin=${fin}&pour=${ids[0]}&pour=${ids[1]}&etape=verifier`);
		expect(verifier).toMatchObject({ etape: 'verifier', pour: null });
		expect(await envoyer(actionsCreneau, 'default', l, [['debut', debut], ['fin', fin], ['pour', ids[0]], ['pour', String(jeu.alice.id)]])).toMatchObject({ status: 400, data: { message: 'Collègue indisponible sur ce créneau.' } });
		await expect(envoyer(actionsCreneau, 'default', l, [['debut', debut], ['fin', fin], ['pour', ids[0]], ['pour', ids[1]]])).rejects.toMatchObject({ status: 303 });
	});

	it('rien de coché : un message ; destinataire non choisi : un message', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		expect(await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['pour', 'tous']])).toMatchObject({ status: 400, data: { message: 'Choisissez au moins un jour.' } });
		expect(await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['periode', `${nuit.debut}|${nuit.fin}`]])).toMatchObject({ status: 400, data: { message: 'Choisissez « Tout le monde » ou un collègue.' } });
	});

	it('parcours : une étape demandée sans les précédentes revient à celle qui manque, en le disant ; le jour venu du planning est pré-choisi', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		expect(await charger(demander, locaux(jeu.base, jeu.alice), '/remplacements/demander?etape=verifier')).toMatchObject({ etape: 'quand', message: 'Choisissez au moins un jour.' });
		const p = encodeURIComponent(`${nuit.debut}|${nuit.fin}`);
		expect(await charger(demander, locaux(jeu.base, jeu.alice), `/remplacements/demander?p=${p}&etape=verifier`)).toMatchObject({ etape: 'qui', message: 'Choisissez « Tout le monde » ou un collègue.' });
		const duJour = await charger(demander, locaux(jeu.base, jeu.alice), `/remplacements/demander?jour=${nuit.debut.slice(0, 10)}`);
		expect(duJour).toMatchObject({ etape: 'quand', choisies: [{ debut: nuit.debut, fin: nuit.fin }], message: null });
		expect(duJour.semaine.tranches.some((t: { debut: string }) => t.debut === nuit.debut)).toBe(true);
	});

	it('échange : ma période, le collègue, sa période, vérifier ; puis la proposition', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const p = encodeURIComponent(`${nuit.debut}|${nuit.fin}`);
		const avec = await charger(demander, locaux(jeu.base, jeu.alice), `/remplacements/demander?mode=echange&p=${p}&etape=avec`);
		expect(avec).toMatchObject({ mode: 'echange', etape: 'avec' });
		const bruno = avec.echangeables.find((c: { prenom: string }) => c.prenom === 'Bruno');
		const sienne = await charger(demander, locaux(jeu.base, jeu.alice), `/remplacements/demander?mode=echange&p=${p}&avec=${bruno.id}&etape=sienne`);
		expect(sienne).toMatchObject({ etape: 'sienne', avec: { prenom: 'Bruno' } });
		const sa = sienne.semainesAvec.flatMap((s: { tranches: { etat: string }[] }) => s.tranches).find((t: { etat: string }) => t.etat === 'libre');
		const verifier = await charger(demander, locaux(jeu.base, jeu.alice), `/remplacements/demander?mode=echange&p=${p}&avec=${bruno.id}&ps=${encodeURIComponent(`${sa.debut}|${sa.fin}`)}&etape=verifier`);
		expect(verifier).toMatchObject({ etape: 'verifier', choisiesAvec: [{ debut: sa.debut, fin: sa.fin }] });
		await expect(
			envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['mode', 'echange'], ['periode', `${nuit.debut}|${nuit.fin}`], ['avec', String(bruno.id)], ['periodeCible', `${sa.debut}|${sa.fin}`]])
		).rejects.toMatchObject({ status: 303 });
	});

	it('une demande d’un autre : 403 ; inconnue : 404', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const id = await demanderRemplacement(jeu.base, jeu.alice, { periodes: [nuit], cibleId: jeu.chef.id }, maintenantParis(), centre.astreinte);
		await expect(charger(detail, locaux(jeu.base, jeu.bruno), `/remplacements/${id}`, { id: String(id) })).rejects.toMatchObject({ status: 403 });
		await expect(charger(detail, locaux(jeu.base, jeu.alice), '/remplacements/999', { id: '999' })).rejects.toMatchObject({ status: 404 });
	});

	it('échanger une manœuvre : rien à échanger sans manœuvre par équipe', async () => {
		const jeu = await preparer();
		expect(await charger(manoeuvre, locaux(jeu.base, jeu.alice), '/remplacements/manoeuvre')).toMatchObject({ miennes: [], collegues: [], mienne: null });
	});

	it('échanger ma place à une manœuvre : lancé depuis le planning, parcours court ; une manœuvre qui ne s’échange pas est signalée', async () => {
		const jeu = await preparer();
		const jour = (n: number) => `${new Date(Date.parse(`${maintenantParis().slice(0, 10)}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)}T08:30`;
		const m1 = await enregistrerManoeuvre(jeu.base, jeu.chef, { debut: jour(5), theme: 'Secourisme', lieu: 'Caserne', convoques: [jeu.ids[0]!], petitDejeuner: false }, maintenantParis());
		const m2 = await enregistrerManoeuvre(jeu.base, jeu.chef, { debut: jour(6), theme: 'Incendie', lieu: 'Caserne', convoques: [jeu.ids[1]!], petitDejeuner: false }, maintenantParis());
		const tous = await enregistrerManoeuvre(jeu.base, jeu.chef, { debut: jour(7), theme: 'Sainte Barbe', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, maintenantParis());
		const court = await charger(manoeuvre, locaux(jeu.base, jeu.alice), `/remplacements/manoeuvre?mienne=${m1}&depuis=planning`);
		expect(court).toMatchObject({ court: true, etape: 'sienne', mienne: { id: m1 }, message: null });
		expect(court.collegues.flatMap((c: { manoeuvres: { id: number }[] }) => c.manoeuvres.map((m) => m.id))).toContain(m2);
		const bruno = court.collegues.find((c: { prenom: string }) => c.prenom === 'Bruno');
		expect(await charger(manoeuvre, locaux(jeu.base, jeu.alice), `/remplacements/manoeuvre?mienne=${m1}&depuis=planning&sienne=${bruno.id}:${m2}&etape=verifier`)).toMatchObject({ etape: 'verifier', sienne: { manoeuvre: { id: m2 } } });
		expect(await charger(manoeuvre, locaux(jeu.base, jeu.alice), `/remplacements/manoeuvre?mienne=${m1}&depuis=planning&etape=verifier`)).toMatchObject({ etape: 'sienne', message: 'Choisissez la manœuvre d’un collègue.' });
		expect(await charger(manoeuvre, locaux(jeu.base, jeu.alice), `/remplacements/manoeuvre?mienne=${tous}&depuis=planning`)).toMatchObject({ court: false, mienne: null, etape: 'mienne', message: expect.stringContaining('ne s’échange pas') });
	});

	it('un créneau : quand, à qui, vérifier ; un refus ramène à « quand » en disant pourquoi ; puis l’envoi', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const decale = (m: string, h: number) => new Date(Date.parse(`${m}:00Z`) + h * 3_600_000).toISOString().slice(0, 16);
		const q = (debut: string, fin: string) => `debut=${debut}&fin=${fin}`;
		const debut = decale(nuit.debut, 1);
		const fin = decale(nuit.debut, 3);
		expect(await charger(creneau, locaux(jeu.base, jeu.alice), '/remplacements/creneau')).toMatchObject({ etape: 'quand', creneau: null, message: null, candidats: [] });
		const trop = await charger(creneau, locaux(jeu.base, jeu.alice), `/remplacements/creneau?${q(debut, decale(nuit.debut, 1.5))}&etape=qui`);
		expect(trop).toMatchObject({ etape: 'quand', message: 'Un créneau dure au moins 1 h.', debut, creneau: null });
		// Une heure ou une date qui n'existe pas : le socle la refuse.
		for (const faux of [`${debut.slice(0, 10)}T24:00`, '2026-11-31T22:00'])
			expect(await charger(creneau, locaux(jeu.base, jeu.alice), `/remplacements/creneau?${q(debut, faux)}&etape=qui`)).toMatchObject({ etape: 'quand', message: 'Indiquez le début et la fin du créneau.' });
		expect(await envoyer(actionsCreneau, 'default', locaux(jeu.base, jeu.alice), [['debut', debut], ['fin', '2026-11-31T22:00'], ['pour', 'tous']])).toMatchObject({ status: 400, data: { message: 'Indiquez le début et la fin du créneau.' } });
		const qui = await charger(creneau, locaux(jeu.base, jeu.alice), `/remplacements/creneau?${q(debut, fin)}&etape=qui`);
		expect(qui).toMatchObject({ etape: 'qui', creneau: { debut, fin }, message: null });
		expect(qui.candidats.map((c: { prenom: string }) => c.prenom)).toContain('Bruno');
		expect(await charger(creneau, locaux(jeu.base, jeu.alice), `/remplacements/creneau?${q(debut, fin)}&etape=verifier`)).toMatchObject({ etape: 'qui', message: 'Choisissez « Tout le monde » ou un collègue.' });
		expect(await envoyer(actionsCreneau, 'default', locaux(jeu.base, jeu.alice), [['debut', debut], ['fin', 'demain'], ['pour', 'tous']])).toMatchObject({ status: 400, data: { message: 'Indiquez le début et la fin du créneau.' } });
		expect(await envoyer(actionsCreneau, 'default', locaux(jeu.base, jeu.alice), [['debut', debut], ['fin', fin]])).toMatchObject({ status: 400, data: { message: 'Choisissez « Tout le monde » ou un collègue.' } });
		await expect(envoyer(actionsCreneau, 'default', locaux(jeu.base, jeu.alice), [['debut', debut], ['fin', fin], ['pour', 'tous'], ['mot', 'Réunion']])).rejects.toMatchObject({ status: 303, location: expect.stringMatching(/^\/remplacements\/\d+\?envoyee$/) });
		// Les mêmes heures, une seconde fois : le refus du socle, en phrase.
		expect(await envoyer(actionsCreneau, 'default', locaux(jeu.base, jeu.alice), [['debut', debut], ['fin', fin], ['pour', 'tous']])).toMatchObject({ status: 400, data: { message: 'Période déjà dans une demande.' } });
	});

	it('sans paramètre, le choix ; tout lien précis va droit au parcours', async () => {
		const jeu = await preparer();
		const l = locaux(jeu.base, jeu.alice);
		const choix = await charger(demander, l, '/remplacements/demander');
		expect(choix).toMatchObject({ choix: true, court: expect.any(Boolean) });
		for (const url of ['?gardes', '?semaine=2026-11-06', '?semaine=2026-11-06&jour=2026-11-09', '?mode=echange', '?p=x&etape=qui']) {
			expect(await charger(demander, l, `/remplacements/demander${url}`), url).toMatchObject({ choix: false });
		}
	});

	it('parcours : une semaine inconnue revient aux cartes ; changer de semaine oublie les jours choisis', async () => {
		const jeu = await preparer();
		const page = await charger(demander, locaux(jeu.base, jeu.alice), '/remplacements/demander?semaine=1999-01-01');
		expect(page.semaine).toBeNull();
		expect(page.etape).toBe('quand');
	});

	it('super administrateur : pas de demande, page sans liste', async () => {
		const jeu = await preparer();
		expect(await charger(load, locaux(jeu.base, { type: 'super', email: 'a@b.fr' }))).toEqual({ personne: false });
	});
});

describe('/remplacements/court', () => {
	it('les débuts possibles de l’agent ; un envoi sans début ou hors du quart d’heure est refusé sur la page', async () => {
		const jeu = await preparer();
		const page = await charger(court, locaux(jeu.base, jeu.alice), '/remplacements/court');
		expect(Array.isArray(page.debuts)).toBe(true);
		expect(await envoyer(actionsCourt, 'default', locaux(jeu.base, jeu.alice), [['duree', '2']])).toMatchObject({ status: 400, data: { message: 'Choisissez l’heure de début.' } });
		expect(await envoyer(actionsCourt, 'default', locaux(jeu.base, jeu.alice), [['debut', '2026-11-09T20:10'], ['duree', '2']])).toMatchObject({ status: 400, data: { message: 'Début au quart d’heure.' } });
		await expect(charger(court, locaux(jeu.base, jeu.chef), '/remplacements/court')).resolves.toBeDefined();
	});

	it('« À qui ? » : un début qui n’est plus possible le dit ; envoyé depuis cette étape sans aucun choix, un message', async () => {
		const jeu = await preparer();
		const l = locaux(jeu.base, jeu.alice);
		expect(await charger(court, l, '/remplacements/court?debut=2000-01-01T10:00&duree=2&etape=qui')).toMatchObject({ etape: 'plage', plage: null, candidats: [], message: 'Ce début n’est plus possible. Choisissez de nouveau.' });
		expect(await charger(court, l, '/remplacements/court')).toMatchObject({ etape: 'plage', message: null });
		expect(await envoyer(actionsCourt, 'default', l, [['debut', '2026-11-09T20:00'], ['duree', '2'], ['qui', '1']])).toMatchObject({ status: 400, data: { message: 'Choisissez « Tout le monde » ou des collègues.' } });
	});
});
