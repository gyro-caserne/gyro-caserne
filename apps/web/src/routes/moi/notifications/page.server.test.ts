import { describe, expect, it } from 'vitest';
import { abonner, attribution, couper, mesNotifications, responsabilite, responsabiliteDroit } from '@gyro-caserne/socle';
import { aujourdhuiParis, maintenantParis } from '#lib/aujourdhui.ts';
import { locaux, preparer, requeteFormulaire } from '../../echanges/de-test.ts';
import { actions, load } from './+page.server';

/* eslint-disable @typescript-eslint/no-explicit-any */
const charger = (locals: unknown) => (load as any)({ locals });
const agir = async (nom: 'toutCouper' | 'reactiver' | 'urgences' | 'courriel' | 'sujet' | 'suivreEquipe', locals: unknown, champs: [string, string][]) => (actions[nom] as any)({ locals, request: await requeteFormulaire(champs) });

describe('/moi/notifications', () => {
	it('demande la connexion ; le super administrateur, sans fiche, retourne à Moi', async () => {
		await expect(charger({ acteur: null })).rejects.toMatchObject({ status: 303, location: '/connexion' });
		await expect(charger({ acteur: { type: 'super', email: 'a@b.fr' } })).rejects.toMatchObject({ status: 303, location: '/moi' });
	});

	it('la clé publique du centre (nulle sans secrets), « tout » coupé ou non, les lieux coupés, les appareils', async () => {
		const { base, e1, alice } = await preparer();
		await couper(base, alice, `mur:equipe:${e1.id}`, true, maintenantParis());
		await abonner(base, alice, { endpoint: 'https://fcm.googleapis.com/fcm/send/a', p256dh: 'BCle', auth: 'secret', appareil: '' }, maintenantParis());
		expect(await charger({ ...locaux(base, alice), clePublique: 'BPub' })).toEqual({ clePublique: 'BPub', tout: false, coupes: [{ lieu: `mur:equipe:${e1.id}`, nom: e1.nom }], appareils: 1, urgences: null, courriel: null, renfort: null, sujets: { remplacements: true, mentions: true, engins: true, demandes: true, planning: true, vie: true } });
		expect((await charger(locaux(base, alice))).clePublique).toBeNull();
	});

	it('« Tout couper » puis rallumer ; « Réactiver » un lieu', async () => {
		const { base, e1, alice } = await preparer();
		const locals = locaux(base, alice);
		expect(await agir('toutCouper', locals, [['oui', '1']])).toEqual({ succes: 'Plus rien ne sonne au téléphone.' });
		expect((await mesNotifications(base, alice, aujourdhuiParis())).tout).toBe(true);
		expect(await agir('toutCouper', locals, [['oui', '0']])).toEqual({ succes: 'Les notifications sonnent à nouveau.' });
		expect((await mesNotifications(base, alice, aujourdhuiParis())).tout).toBe(false);
		await couper(base, alice, `mur:equipe:${e1.id}`, true, maintenantParis());
		expect(await agir('reactiver', locals, [['lieu', `mur:equipe:${e1.id}`]])).toEqual({ succes: 'Réactivé.' });
		expect((await mesNotifications(base, alice, aujourdhuiParis())).coupes).toEqual([]);
		expect(await agir('reactiver', locals, [['lieu', 'ailleurs']])).toMatchObject({ status: 400 });
	});
	it('le chef coupe puis rallume les urgences du centre ; elles ne sont pas dans la liste des lieux coupés', async () => {
		const { base, chef } = await preparer();
		expect((await charger(locaux(base, chef))).urgences).toBe(true);
		expect(await agir('urgences', locaux(base, chef), [['oui', '0']])).toMatchObject({ succes: expect.any(String) });
		expect(await charger(locaux(base, chef))).toMatchObject({ urgences: false, coupes: [] });
		await agir('urgences', locaux(base, chef), [['oui', '1']]);
		expect((await charger(locaux(base, chef))).urgences).toBe(true);
	});
	it('qui tient un rôle reçoit les demandes par e-mail, par défaut ; il peut le couper puis le rallumer ; pas un agent sans rôle', async () => {
		const { base, chef, alice } = await preparer();
		expect((await charger(locaux(base, chef))).courriel).toBe(true);
		expect((await charger(locaux(base, alice))).courriel).toBeNull();
		await agir('courriel', locaux(base, chef), [['oui', '0']]);
		expect(await charger(locaux(base, chef))).toMatchObject({ courriel: false, coupes: [] });
		await agir('courriel', locaux(base, chef), [['oui', '1']]);
		expect((await charger(locaux(base, chef))).courriel).toBe(true);
	});
	it('un sujet : cloche seule, sans téléphone, puis de nouveau au téléphone ; un sujet inconnu est refusé', async () => {
		const { base, alice } = await preparer();
		const locals = locaux(base, alice);
		expect(await agir('sujet', locals, [['sujet', 'remplacements']])).toEqual({ succes: 'Remplacements, dans la cloche seulement.' });
		expect((await charger(locals)).sujets).toMatchObject({ remplacements: false, engins: true });
		expect(await agir('sujet', locals, [['sujet', 'remplacements'], ['oui', '1']])).toEqual({ succes: 'Remplacements, de nouveau au téléphone.' });
		expect((await charger(locals)).sujets.remplacements).toBe(true);
		expect(await agir('sujet', locals, [['sujet', 'tout']])).toMatchObject({ status: 400 });
		expect((await mesNotifications(base, alice, aujourdhuiParis())).tout).toBe(false);
	});

	it('le renfort polyvalent choisit les équipes qui le font sonner ; refusé à qui n’a pas le droit', async () => {
		const { base, alice, bruno, e2 } = await preparer();
		const [role] = await base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
		await base.insert(responsabiliteDroit).values({ responsabiliteId: role!.id, droit: 'RENFORT_POLYVALENT' });
		await base.insert(attribution).values({ personneId: alice.id, responsabiliteId: role!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		expect((await charger(locaux(base, alice))).renfort.find((e: { id: number }) => e.id === e2.id)).toEqual({ id: e2.id, nom: e2.nom, suivie: false });
		expect(await agir('suivreEquipe', locaux(base, alice), [['equipe', String(e2.id)], ['oui', '1']])).toEqual({ succes: `${e2.nom}, ses murs sonnent sur votre téléphone.` });
		expect((await charger(locaux(base, alice))).renfort.find((e: { id: number }) => e.id === e2.id).suivie).toBe(true);
		expect(await agir('suivreEquipe', locaux(base, alice), [['equipe', String(e2.id)], ['oui', '0']])).toEqual({ succes: `${e2.nom}, ses murs ne sonnent plus.` });
		expect(await agir('suivreEquipe', locaux(base, bruno), [['equipe', String(e2.id)], ['oui', '1']])).toMatchObject({ status: 400 });
		expect(await agir('suivreEquipe', locaux(base, alice), [['equipe', 'x'], ['oui', '1']])).toMatchObject({ status: 400 });
	});
});
