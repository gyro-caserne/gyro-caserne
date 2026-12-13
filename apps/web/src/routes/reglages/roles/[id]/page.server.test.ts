import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { attribuer, creerResponsabilite, DonneeInvalide, journal, lireFiche, reglerPrevenir, responsabilite, responsabiliteDroit, typeEngin } from '@gyro-caserne/socle';
import { charger, envoyer, locaux, preparer } from '../../de-test.ts';
import { aujourdhuiParis } from '#lib/aujourdhui.ts';
import { echec } from '#lib/server/formulaire-reglages.ts';
import { actions, load } from './+page.server';

const agir = (nom: string, locals: unknown, id: number, corps: [string, string][]) => envoyer(actions, nom, locals, corps, { id: String(id) });
// Le formulaire principal tel qu'envoyé par la page, sans les niveaux.
// « Doit toujours être tenu » décoché : la case n'est pas envoyée.
// Un second mandat, dans un autre comité, pour la même personne.
const attribuerAussi = (base: Parameters<typeof attribuer>[0], personneId: number, responsabiliteId: number, comiteId: number) =>
	attribuer(base, { type: 'super', email: 'admin@exemple.fr' }, { personneId, responsabiliteId, perimetre: { type: 'comite', id: comiteId }, debut: '2026-01-01' }, aujourdhuiParis());
const fiche = (nom: string, attributeur = 'chef_centre'): [string, string][] => [['nom', nom], ['attributeur', attributeur]];

describe('page d’un rôle', () => {
	it('refuse un agent ordinaire, au chargement et pour chaque action ; 404 pour un rôle inconnu', async () => {
		const { base, ordinaire, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		await expect(charger(load, locaux(base, ordinaire), { id: String(engins.id) })).rejects.toMatchObject({ status: 403 });
		for (const nom of Object.keys(actions)) {
			await expect(agir(nom, locaux(base, ordinaire), engins.id, [...fiche('X'), ['confirmation', 'oui'], ['domaine', 'tout']])).rejects.toMatchObject({ status: 403 });
		}
		await expect(charger(load, locaux(base, referent), { id: '999' })).rejects.toMatchObject({ status: 404 });
		await expect(charger(load, locaux(base, referent), { id: 'abc' })).rejects.toMatchObject({ status: 404 });
	});

	it('les zones pour lesquelles le rôle est prévenu', async () => {
		const { base, chef, resp } = await preparer();
		const pharmacie = await resp('Référent pharmacie');
		expect((await charger(load, locaux(base, chef), { id: String(pharmacie.id) })).prevenuPour).toEqual([]);
		const [vsav] = await base.select().from(typeEngin).where(eq(typeEngin.nom, 'VSAV'));
		const zone = (await lireFiche(base, vsav!.id)).zones[1]!;
		await reglerPrevenir(base, chef, vsav!.id, zone.ref, [pharmacie.id], '2026-11-24T10:00');
		expect((await charger(load, locaux(base, chef), { id: String(pharmacie.id) })).prevenuPour).toEqual([{ zone: zone.nom, types: ['VSAV'] }]);
	});

	it('rôle système : lecture seule, et le serveur refuse toute modification', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const chefEq = await resp('Chef de garde');
		const data = await charger(load, locaux(base, chef), { id: String(chefEq.id) });
		expect(data.raison).toContain('système');
		const avant = await droitsDe(chefEq.id);
		for (const nom of ['enregistrer', 'revenir', 'detail']) {
			const r = await agir(nom, locaux(base, chef), chefEq.id, [...fiche('Chef de garde'), ['niveau-planning', '3'], ['droits', 'VOIR_PLANNING'], ['domaine', 'tout']]);
			expect(r).toMatchObject({ status: 400, data: { message: expect.stringContaining('système') } });
		}
		expect(await droitsDe(chefEq.id)).toEqual(avant);
	});

	it('référent technique sur un rôle à droit de pouvoir : lecture seule et refus du serveur, rien d’écrit', async () => {
		const { base, referent, resp, droitsDe } = await preparer();
		const rap = await resp('Rapporteur de comité');
		expect((await charger(load, locaux(base, referent), { id: String(rap.id) })).raison).toContain('administration');
		const avant = await droitsDe(rap.id);
		const e = await agir('enregistrer', locaux(base, referent), rap.id, [...fiche('Rapporteur de comité', 'comite_vise'), ['niveau-stock', '1']]);
		expect(e).toMatchObject({ status: 403, data: { cible: 'role', message: expect.stringContaining('chef de centre') } });
		const a = await agir('archiver', locaux(base, referent), rap.id, [['confirmation', 'oui']]);
		expect(a).toMatchObject({ status: 403 });
		expect(await droitsDe(rap.id)).toEqual(avant);
		expect((await resp('Rapporteur de comité')).archiveeLe).toBeNull();
	});

	it('enregistre un niveau : seul ce domaine change', async () => {
		const { base, referent, resp, droitsDe } = await preparer();
		const pharma = await resp('Référent pharmacie');
		const r = await agir('enregistrer', locaux(base, referent), pharma.id, [...fiche('Référent pharmacie'), ['niveau-engins', '1'], ['niveau-stock', '1'], ['niveau-planning', '0'], ['icone', 'coeur']]);
		expect(r).toMatchObject({ cible: 'role', succes: expect.stringContaining('Référent pharmacie') });
		expect(await droitsDe(pharma.id)).toEqual(['GERER_FICHES', 'GERER_STOCK', 'TRAITER_ANOMALIE']);
		expect((await resp('Référent pharmacie')).icone).toBe('coeur');
	});

	it('le droit de suivi des activités du planning s’attache à un rôle, par son domaine', async () => {
		const { base, chef, droitsDe } = await preparer();
		const [suivi] = await base.insert(responsabilite).values({ nom: 'Suivi des activités', nature: 'mission', typePerimetre: 'centre' }).returning();
		const r = await agir('enregistrer', locaux(base, chef), suivi!.id, [...fiche('Suivi des activités'), ['niveau-activites', '1']]);
		expect(r).toMatchObject({ cible: 'role', succes: expect.any(String) });
		expect(await droitsDe(suivi!.id)).toEqual(['SUIVRE_PLANNING']);
	});

	it('le droit de suivi ne s’ajoute pas à un rôle système (Chef de garde compris)', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const chefEq = await resp('Chef de garde');
		const avant = await droitsDe(chefEq.id);
		expect(await agir('enregistrer', locaux(base, chef), chefEq.id, [...fiche('Chef de garde'), ['niveau-activites', '1']])).toMatchObject({ status: 400 });
		expect(await agir('detail', locaux(base, chef), chefEq.id, [['droits', 'SUIVRE_PLANNING'], ...avant.map((d: string) => ['droits', d] as [string, string])])).toMatchObject({ status: 400 });
		expect(await droitsDe(chefEq.id)).toEqual(avant);
		expect(avant).not.toContain('SUIVRE_PLANNING');
	});

	it('le droit de mentionner tout le mur s’attache à un rôle créé, par son domaine ; jamais à un rôle système', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const [annonces] = await base.insert(responsabilite).values({ nom: 'Annonces', nature: 'mission', typePerimetre: 'centre' }).returning();
		expect(await agir('enregistrer', locaux(base, chef), annonces!.id, [...fiche('Annonces'), ['niveau-mentions', '1']])).toMatchObject({ cible: 'role', succes: expect.any(String) });
		expect(await droitsDe(annonces!.id)).toEqual(['MENTIONNER_TOUS']);
		const chefEq = await resp('Chef de garde');
		const avant = await droitsDe(chefEq.id);
		expect(await agir('enregistrer', locaux(base, chef), chefEq.id, [...fiche('Chef de garde'), ['niveau-mentions', '1']])).toMatchObject({ status: 400 });
		expect(await droitsDe(chefEq.id)).toEqual(avant);
	});

	it('le renfort polyvalent s’attache à un rôle créé tenu pour le centre ; jamais à un rôle système', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const [joker] = await base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
		expect(await agir('enregistrer', locaux(base, chef), joker!.id, [...fiche('Renfort polyvalent'), ['niveau-renfort', '1']])).toMatchObject({ cible: 'role', succes: expect.any(String) });
		expect(await droitsDe(joker!.id)).toEqual(['RENFORT_POLYVALENT']);
		const adjoint = await resp('Chef de centre adjoint');
		const avant = await droitsDe(adjoint.id);
		expect(await agir('enregistrer', locaux(base, chef), adjoint.id, [...fiche('Chef de centre adjoint'), ['niveau-renfort', '1']])).toMatchObject({ status: 400 });
		expect(await droitsDe(adjoint.id)).toEqual(avant);
	});

	it('passer un rôle à une équipe ou un comité retire le renfort polyvalent, sans impasse', async () => {
		const { base, chef, droitsDe } = await preparer();
		const [joker] = await base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
		await base.insert(responsabiliteDroit).values((['RENFORT_POLYVALENT', 'GERER_STOCK'] as const).map((droit) => ({ responsabiliteId: joker!.id, droit })));
		expect(await agir('enregistrer', locaux(base, chef), joker!.id, [...fiche('Renfort polyvalent'), ['portee', 'equipe'], ['niveau-renfort', '1']])).toMatchObject({ cible: 'role', succes: expect.any(String) });
		expect(await droitsDe(joker!.id)).toEqual(['GERER_STOCK']);
	});

	it('le refus du socle pour une équipe ou un comité se dit en phrase claire', () => {
		expect(echec(new DonneeInvalide('Le renfort polyvalent se donne pour tout le centre'), 'role')).toMatchObject({ status: 400, data: { message: 'Le renfort polyvalent se donne pour tout le centre.' } });
	});

	it('un domaine « Sur mesure » non touché garde ses droits', async () => {
		const { base, chef, droitsDe } = await preparer();
		const [mesure] = await base.insert(responsabilite).values({ nom: 'Planificateur', nature: 'mission', typePerimetre: 'centre' }).returning();
		await base.insert(responsabiliteDroit).values([{ responsabiliteId: mesure!.id, droit: 'GERER_PLANNING' }, { responsabiliteId: mesure!.id, droit: 'LIRE_SALON' }]);
		const r = await agir('enregistrer', locaux(base, chef), mesure!.id, [...fiche('Planificateur'), ['niveau-planning', 'sur_mesure'], ['niveau-stock', '0'], ['administration', 'oui']]);
		expect(r.succes).toBeDefined();
		expect(await droitsDe(mesure!.id)).toEqual(['GERER_PLANNING', 'LIRE_SALON']);
		expect(await base.select().from(journal).where(eq(journal.action, 'modifier_responsabilite'))).toHaveLength(0);
	});

	it('le référent qui envoie une case d’administration est refusé, rien d’écrit', async () => {
		const { base, referent, resp, droitsDe } = await preparer();
		const engins = await resp('Référent engins');
		const avant = await droitsDe(engins.id);
		const r = await agir('enregistrer', locaux(base, referent), engins.id, [...fiche('Référent engins'), ['administration', 'oui'], ['admin', 'GERER_ACCES']]);
		expect(r).toMatchObject({ status: 403 });
		const d = await agir('detail', locaux(base, referent), engins.id, [...avant.map((x): [string, string] => ['droits', x]), ['droits', 'GERER_ACCES']]);
		expect(d).toMatchObject({ status: 403, data: { cible: 'detail' } });
		expect(await droitsDe(engins.id)).toEqual(avant);
	});

	it('sans les cases d’administration, les droits de pouvoir restent ; le chef les coche', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const rap = await resp('Rapporteur de comité');
		await agir('enregistrer', locaux(base, chef), rap.id, [...fiche('Rapporteur de comité', 'comite_vise'), ['niveau-stock', '1']]);
		expect(await droitsDe(rap.id)).toEqual(['ATTRIBUER_RESPONSABILITE', 'GERER_STOCK']);
		await agir('enregistrer', locaux(base, chef), rap.id, [...fiche('Rapporteur de comité', 'comite_vise'), ['administration', 'oui']]);
		expect(await droitsDe(rap.id)).toEqual(['GERER_STOCK']);
		const engins = await resp('Référent engins');
		await agir('enregistrer', locaux(base, chef), engins.id, [...fiche('Référent engins'), ['administration', 'oui'], ['admin', 'GERER_COMITES']]);
		expect(await droitsDe(engins.id)).toEqual(['GERER_COMITES', 'GERER_FICHES', 'TRAITER_ANOMALIE']);
	});

	it('passer un rôle à « Un comité » retire les droits des domaines qui disparaissent (suivi, mentions), sans impasse', async () => {
		const { base, chef, droitsDe } = await preparer();
		const [annonces] = await base.insert(responsabilite).values({ nom: 'Annonces', nature: 'mission', typePerimetre: 'centre' }).returning();
		await base.insert(responsabiliteDroit).values((['MENTIONNER_TOUS', 'SUIVRE_PLANNING', 'GERER_STOCK'] as const).map((droit) => ({ responsabiliteId: annonces!.id, droit })));
		const r = await agir('enregistrer', locaux(base, chef), annonces!.id, [...fiche('Annonces', 'comite_vise'), ['portee', 'comite'], ['niveau-mentions', '1'], ['niveau-activites', '1']]);
		expect(r).toMatchObject({ cible: 'role', succes: expect.any(String) });
		expect(await droitsDe(annonces!.id)).toEqual(['GERER_STOCK']);
	});

	it('les refus du socle sur ces droits tenus pour un comité se disent en phrase claire', () => {
		for (const brut of ['Le suivi des activités du planning se donne pour le centre ou une équipe', 'Le droit de mentionner tout le mur se donne pour le centre ou une équipe']) {
			expect(echec(new DonneeInvalide(brut), 'role')).toMatchObject({ status: 400, data: { message: `${brut}.` } });
		}
	});

	it('un droit du centre (gérer les accès…) sur un rôle de comité : refusé avec une phrase claire, rien d’écrit', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const rap = await resp('Rapporteur de comité');
		const r = await agir('enregistrer', locaux(base, chef), rap.id, [...fiche('Rapporteur de comité', 'comite_vise'), ['administration', 'oui'], ['admin', 'ATTRIBUER_RESPONSABILITE'], ['admin', 'GERER_ACCES']]);
		expect(r).toMatchObject({ status: 400, data: { cible: 'role', message: expect.stringContaining('ne se donnent qu’à un rôle tenu pour tout le centre') } });
		expect(await droitsDe(rap.id)).toEqual(['ATTRIBUER_RESPONSABILITE']);
	});

	it('« Doit toujours être tenu » : coché, une fonction ; décoché, une mission', async () => {
		const { base, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		expect(await agir('enregistrer', locaux(base, referent), engins.id, [...fiche('Référent engins'), ['toujours', '1']])).toMatchObject({ succes: expect.any(String) });
		expect((await resp('Référent engins')).nature).toBe('fonction');
		expect(await agir('enregistrer', locaux(base, referent), engins.id, fiche('Référent engins'))).toMatchObject({ succes: expect.any(String) });
		expect((await resp('Référent engins')).nature).toBe('mission');
	});

	it('met l’erreur du nom sur le champ', async () => {
		const { base, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		const r = await agir('enregistrer', locaux(base, referent), engins.id, fiche(' référent PHARMACIE '));
		expect(r).toMatchObject({ status: 400, data: { cible: 'role', erreurs: { nom: expect.stringContaining('déjà') } } });
	});

	it('après un refus, renvoie les niveaux, les cases d’administration et l’icône choisis', async () => {
		const { base, chef, resp } = await preparer();
		const engins = await resp('Référent engins');
		const r = await agir('enregistrer', locaux(base, chef), engins.id, [...fiche('Référent pharmacie'), ['niveau-stock', '1'], ['niveau-planning', 'sur_mesure'], ['administration', 'oui'], ['admin', 'GERER_COMITES'], ['icone', 'ballon']]);
		expect(r).toMatchObject({ status: 400, data: { valeurs: { niveaux: { stock: '1', planning: 'sur_mesure' }, admin: ['GERER_COMITES'], icone: 'ballon' } } });
	});

	it('renommer un rôle sans icône garde l’icône affichée avant', async () => {
		const { base, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		await agir('enregistrer', locaux(base, referent), engins.id, [...fiche('Référent véhicules'), ['icone', 'camion']]);
		expect((await resp('Référent véhicules')).icone).toBe('camion');
		const pharma = await resp('Référent pharmacie');
		await agir('enregistrer', locaux(base, referent), pharma.id, fiche('Référent pharmacie'));
		expect((await resp('Référent pharmacie')).icone).toBeNull();
	});

	it('« Revenir au modèle » rend les droits du modèle, domaine par domaine ou en entier', async () => {
		const { base, chef, droitsDe } = await preparer();
		const id = await creerResponsabilite(base, chef, { nom: 'Référent matériel', nature: 'mission', portee: 'centre', attributeur: { type: 'chef_centre' }, droits: ['GERER_STOCK', 'RESERVER'], modele: 'referent_materiel' }, '2026-01-01');
		const stock = await agir('revenir', locaux(base, chef), id, [['domaine', 'stock']]);
		expect(stock.succes).toBeDefined();
		expect(await droitsDe(id)).toEqual(['RESERVER']);
		await agir('revenir', locaux(base, chef), id, [['domaine', 'tout']]);
		expect(await droitsDe(id)).toEqual(['GERER_FICHES', 'TRAITER_ANOMALIE']);
	});

	it('« Revenir au modèle » ne touche que les domaines : salons et droits hors domaine restent', async () => {
		const { base, chef, droitsDe } = await preparer();
		const id = await creerResponsabilite(base, chef, { nom: 'Référent matériel', nature: 'mission', portee: 'centre', attributeur: { type: 'chef_centre' }, droits: ['GERER_STOCK', 'LIRE_SALON', 'FAIRE_PRISE_DE_GARDE'], modele: 'referent_materiel' }, '2026-01-01');
		await agir('revenir', locaux(base, chef), id, [['domaine', 'stock']]);
		expect(await droitsDe(id)).toEqual(['FAIRE_PRISE_DE_GARDE', 'LIRE_SALON']);
		await agir('revenir', locaux(base, chef), id, [['domaine', 'tout']]);
		expect(await droitsDe(id)).toEqual(['FAIRE_PRISE_DE_GARDE', 'GERER_FICHES', 'LIRE_SALON', 'TRAITER_ANOMALIE']);
	});

	it('« Tout revenir » rend aussi les droits d’administration du modèle à qui gère le pouvoir, pas aux autres', async () => {
		const { base, chef, referent, droitsDe } = await preparer();
		const id = await creerResponsabilite(base, chef, { nom: 'Rapporteur bis', nature: 'mission', portee: 'comite', attributeur: { type: 'comite_vise' }, droits: ['GERER_STOCK'], modele: 'rapporteur_comite' }, '2026-01-01');
		await agir('revenir', locaux(base, referent), id, [['domaine', 'tout']]);
		expect(await droitsDe(id)).toEqual([]);
		await agir('revenir', locaux(base, chef), id, [['domaine', 'tout']]);
		expect(await droitsDe(id)).toEqual(['ATTRIBUER_RESPONSABILITE']);
	});

	it('n’enregistre pas l’icône de repli affichée ; enregistre celle choisie', async () => {
		const { base, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		await agir('enregistrer', locaux(base, referent), engins.id, [...fiche('Référent engins'), ['icone', 'camion']]);
		expect((await resp('Référent engins')).icone).toBeNull();
		await agir('enregistrer', locaux(base, referent), engins.id, [...fiche('Référent engins'), ['icone', 'ballon']]);
		expect((await resp('Référent engins')).icone).toBe('ballon');
	});

	it('« Tout revenir » sur un rôle d’équipe : les droits du centre du modèle ne reviennent pas', async () => {
		const { base, chef, droitsDe } = await preparer();
		const id = await creerResponsabilite(base, chef, { nom: 'Technique équipe', nature: 'mission', portee: 'equipe', attributeur: { type: 'chef_centre' }, droits: ['GERER_STOCK'], modele: 'referent_technique' }, '2026-01-01');
		const r = await agir('revenir', locaux(base, chef), id, [['domaine', 'tout']]);
		expect(r).toMatchObject({ succes: 'Le rôle est revenu à son modèle.' });
		expect(await droitsDe(id)).toEqual([]);
	});

	it('sans modèle, rien à revenir', async () => {
		const { base, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		expect(await agir('revenir', locaux(base, referent), engins.id, [['domaine', 'tout']])).toMatchObject({ status: 400 });
	});

	it('détail droit par droit : garde les droits de pouvoir de qui ne les gère pas', async () => {
		const { base, chef, referent, resp, droitsDe } = await preparer();
		const engins = await resp('Référent engins');
		await base.insert(responsabiliteDroit).values({ responsabiliteId: engins.id, droit: 'GERER_ACCES' });
		await agir('detail', locaux(base, chef), engins.id, [['droits', 'VOIR_PLANNING'], ['droits', 'GERER_ACCES']]);
		expect(await droitsDe(engins.id)).toEqual(['GERER_ACCES', 'VOIR_PLANNING']);
		const pharma = await resp('Référent pharmacie');
		const r = await agir('detail', locaux(base, referent), pharma.id, [['droits', 'FAIRE_PRISE_DE_GARDE']]);
		expect(r).toMatchObject({ cible: 'detail', succes: expect.any(String) });
		expect(await droitsDe(pharma.id)).toEqual(['FAIRE_PRISE_DE_GARDE']);
	});

	it('les droits sans effet : jamais proposés, gardés tels quels s’ils sont déjà là', async () => {
		const { base, chef, resp, droitsDe } = await preparer();
		const engins = await resp('Référent engins');
		const data = await charger(load, locaux(base, chef), { id: String(engins.id) });
		expect(data.droitsMetier).not.toContain('VOIR_MOTIFS_ABSENCE');
		expect(data.droitsMetier).not.toContain('VOIR_ANNUAIRE');
		await base.insert(responsabiliteDroit).values({ responsabiliteId: engins.id, droit: 'VOIR_MOTIFS_ABSENCE' });
		await agir('detail', locaux(base, chef), engins.id, [['droits', 'GERER_STOCK']]);
		expect(await droitsDe(engins.id)).toEqual(['GERER_STOCK', 'VOIR_MOTIFS_ABSENCE']);
		// Envoyé à la main, il n'est pas ajouté.
		await agir('detail', locaux(base, chef), engins.id, [['droits', 'GERER_STOCK'], ['droits', 'VOIR_ANNUAIRE']]);
		expect(await droitsDe(engins.id)).toEqual(['GERER_STOCK', 'VOIR_MOTIFS_ABSENCE']);
	});

	it('archive avec confirmation seulement, jamais un rôle système', async () => {
		const { base, referent, resp } = await preparer();
		const engins = await resp('Référent engins');
		expect(await agir('archiver', locaux(base, referent), engins.id, [])).toMatchObject({ status: 400, data: { cible: 'archiver', message: expect.stringContaining('confirme') } });
		expect(await agir('archiver', locaux(base, referent), engins.id, [['confirmation', 'oui']])).toMatchObject({ succes: expect.any(String) });
		expect((await resp('Référent engins')).archiveeLe).not.toBeNull();
		const sys = await resp('Chef de garde');
		expect(await agir('archiver', locaux(base, referent), sys.id, [['confirmation', 'oui']])).toMatchObject({ status: 400, data: { message: expect.stringContaining('système') } });
	});

	it('restaure un rôle archivé, sans ses anciens titulaires ; refuse un rôle actif', async () => {
		const { base, referent, resp, donner } = await preparer();
		const engins = await resp('Référent engins');
		await donner('t@exemple.fr', 'Référent engins');
		expect(await agir('restaurer', locaux(base, referent), engins.id, [])).toMatchObject({ status: 400, data: { cible: 'restaurer', message: 'Ce rôle n’est pas archivé.' } });
		await agir('archiver', locaux(base, referent), engins.id, [['confirmation', 'oui']]);
		expect(await agir('restaurer', locaux(base, referent), engins.id, [])).toMatchObject({ cible: 'restaurer', succes: 'Le rôle est restauré. Nommez de nouveau ses titulaires.' });
		expect((await resp('Référent engins')).archiveeLe).toBeNull();
		const data = await charger(load, locaux(base, referent), { id: String(engins.id) });
		expect(data).toMatchObject({ raison: null, role: { titulaires: 0, mandats: 0 } });
	});

	it('restaurer : refusé avec une phrase claire si un rôle actif porte le même nom', async () => {
		const { base, chef, resp } = await preparer();
		const membre = await resp('Membre de comité');
		await agir('archiver', locaux(base, chef), membre.id, [['confirmation', 'oui']]);
		await base.insert(responsabilite).values({ nom: 'Membre de comité ', nature: 'mission', typePerimetre: 'comite' });
		expect(await agir('restaurer', locaux(base, chef), membre.id, [])).toMatchObject({ status: 400, data: { cible: 'restaurer', message: 'Un rôle actif porte déjà ce nom. Renommez-le, puis restaurez celui-ci.' } });
		expect((await resp('Membre de comité')).archiveeLe).not.toBeNull();
	});

	it('le dernier rôle de comité actif : la page le sait, avec les mandats en cours', async () => {
		const { base, chef, resp, com, donner } = await preparer();
		const membre = await resp('Membre de comité');
		const rapporteur = await resp('Rapporteur de comité');
		const deux = await donner('m@exemple.fr', 'Membre de comité', { type: 'comite', id: (await com('Amicale')).id });
		await attribuerAussi(base, deux.id, membre.id, (await com('Comité du centre')).id);
		const avant = await charger(load, locaux(base, chef), { id: String(membre.id) });
		expect(avant).toMatchObject({ dernierDeComite: false, role: { mandats: 2 } });
		await agir('archiver', locaux(base, chef), rapporteur.id, [['confirmation', 'oui']]);
		expect(await charger(load, locaux(base, chef), { id: String(membre.id) })).toMatchObject({ dernierDeComite: true, role: { mandats: 2 } });
		// Un rôle d'une autre portée n'est jamais le dernier rôle de comité.
		expect(await charger(load, locaux(base, chef), { id: String((await resp('Référent engins')).id) })).toMatchObject({ dernierDeComite: false });
	});

	it('« Demandes » : un seul « Enregistrer » pour les droits et le réglage ; monter, retirer, ajouter gardent toute la saisie sans rien enregistrer', async () => {
		const { base, chef, resp } = await preparer();
		const pharma = await resp('Référent pharmacie');
		const lire = async () => (await base.select().from(responsabilite).where(eq(responsabilite.id, pharma.id)))[0]!.demandes;
		const bloc = (etapes: [string, string][], recoit = true, derniere = 'Livrée'): [string, string][] => [['demandes', '1'], ['case-demandes', '1'], ...(recoit ? ([['recoit', '1']] as [string, string][]) : []), ...etapes.flatMap(([id, nom]): [string, string][] => [['etape-id', id], ['etape-nom', nom]]), ['derniere', derniere]];
		expect((await charger(load, locaux(base, chef), { id: String(pharma.id) })).demandesPossibles).toBe(true);
		// Ajouter : la page revient avec la nouvelle étape et le nom saisi ; rien n'est écrit.
		const apercu = await agir('apercu', locaux(base, chef), pharma.id, [...fiche('Pharmacie du centre'), ['niveau-engins', '1'], ...bloc([]), ['nouvelle', 'Commandée'], ['geste', 'ajouter']]);
		expect(apercu).toMatchObject({ cible: 'role', valeurs: { nom: 'Pharmacie du centre', niveaux: { engins: '1' } }, demandes: { recoit: true, etapes: [{ nom: 'Commandée' }], derniere: 'Livrée' } });
		expect(await lire()).toEqual({ etapes: [], derniere: 'Faite' });
		expect((await resp('Référent pharmacie')).nom).toBe('Référent pharmacie');
		// Monter sur une saisie : l'ordre change, les noms saisis restent.
		expect(await agir('apercu', locaux(base, chef), pharma.id, [...fiche('Référent pharmacie'), ...bloc([['', 'Commandée'], ['', 'Reçue']]), ['geste', 'monter:1']])).toMatchObject({ demandes: { etapes: [{ nom: 'Reçue' }, { nom: 'Commandée' }] } });
		// Enregistrer : le nom et le réglage ensemble.
		expect(await agir('enregistrer', locaux(base, chef), pharma.id, [...fiche('Pharmacie du centre'), ...bloc([['', 'Reçue'], ['', 'Commandée']])])).toMatchObject({ cible: 'role', succes: expect.any(String) });
		const r = await lire();
		expect(r).toMatchObject({ etapes: [{ nom: 'Reçue' }, { nom: 'Commandée' }], derniere: 'Livrée' });
		// Un refus du réglage : ses mots, et la saisie revient.
		const refus = await agir('enregistrer', locaux(base, chef), pharma.id, [...fiche('Pharmacie du centre'), ...bloc([[r!.etapes[0]!.id, 'commandée'], [r!.etapes[1]!.id, 'Commandée']])]);
		expect(refus).toMatchObject({ status: 400, data: { cible: 'role', message: expect.stringContaining('nom différent'), demandes: { etapes: [{ nom: 'commandée' }, { nom: 'Commandée' }] } } });
		// Décocher : enregistré avec le reste.
		await agir('enregistrer', locaux(base, chef), pharma.id, [...fiche('Pharmacie du centre'), ...bloc([], false)]);
		expect(await lire()).toBeNull();
	});

	it('« Demandes » : pas pour un rôle système ; le référent habillement, oui, avec ses étapes', async () => {
		const { base, chef, resp } = await preparer();
		expect((await charger(load, locaux(base, chef), { id: String((await resp('Chef de garde')).id) })).demandesPossibles).toBe(false);
		const habillement = await charger(load, locaux(base, chef), { id: String((await resp('Référent habillement')).id) });
		expect(habillement.demandesPossibles).toBe(true);
		expect(habillement.role.demandes).toEqual({ etapes: [{ id: 'estock', nom: 'En stock' }, { id: 'ecommande', nom: 'Commandée au SDIS' }], derniere: 'Livrée' });
	});

	describe('le bloc « Titulaires »', () => {
		it('pour qui peut nommer : les postes du rôle avec leurs gestes ; « Qui le tiendra ? » juste après la création', async () => {
			const { base, chef, resp } = await preparer();
			const chefGarde = await resp('Chef de garde');
			const data = await charger(load, locaux(base, chef), { id: String(chefGarde.id) }, `http://x/reglages/roles/${chefGarde.id}?nouveau`, true);
			expect(data.nouveau).toBe(true);
			expect(data.titulairesDuRole.gestes.agents.length).toBeGreaterThan(0);
			expect(data.titulairesDuRole.postes.length).toBeGreaterThan(1);
			expect(data.titulairesDuRole.postes.every((p: { roleId: number; nommer?: { aPourvoir: boolean } }) => p.roleId === chefGarde.id && p.nommer?.aPourvoir)).toBe(true);
		});

		it('pour qui règle sans nommer : les titulaires, lus, sans geste', async () => {
			const { base, referent, chef, resp } = await preparer();
			const technique = await resp('Référent technique');
			const data = await charger(load, locaux(base, referent), { id: String(technique.id) }, 'http://x/', false);
			expect(data.nouveau).toBe(false);
			expect(data.titulairesDuRole.gestes).toBeNull();
			expect(data.titulairesDuRole.postes).toHaveLength(1);
			expect(data.titulairesDuRole.postes[0]).toMatchObject({ titulaires: [{ id: referent.id }] });
			expect(data.titulairesDuRole.postes[0].nommer).toBeUndefined();
			void chef;
		});

		it('nommer depuis la fiche : pour qui ouvre la fiche, le socle décide du reste', async () => {
			const { base, chef, ordinaire, resp } = await preparer();
			const technique = await resp('Référent technique');
			const corps: [string, string][] = [['poste', `${technique.id}-centre`], ['responsabiliteId', String(technique.id)], ['perimetre', 'centre'], ['personneId', String(ordinaire.id)], ['debut', '2026-01-02']];
			await expect(agir('nommer', locaux(base, ordinaire), technique.id, corps)).rejects.toMatchObject({ status: 403 });
			expect(await agir('nommer', locaux(base, chef), technique.id, corps)).toEqual({ cible: `nommer-${technique.id}-centre`, succes: 'Nomination enregistrée.' });
		});
	});
});
