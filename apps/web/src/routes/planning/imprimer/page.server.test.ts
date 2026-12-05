import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { feteCentre, manoeuvre, personne, profil, semaineChangee } from '@gyro-caserne/socle';
import { load } from './+page.server';
import { load as planning } from '../+page.server';
import { charger, locaux, preparer } from '../de-test.ts';

const imprimer = (locals: unknown, recherche = '') =>
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	(load as any)({ locals, url: new URL(`http://x/planning/imprimer${recherche}`) });

describe('/planning/imprimer', () => {
	it('demande la connexion ; refuse qui ne voit pas le planning (403)', async () => {
		await expect(imprimer({ acteur: null })).rejects.toMatchObject({ status: 303, location: '/connexion' });
		const { base } = await preparer();
		const [ext] = await base.select().from(profil).where(eq(profil.nom, 'Réserve citoyenne'));
		const [x] = await base.insert(personne).values({ email: 'x@exemple.fr', prenom: 'X', nom: 'Y', profilId: ext!.id }).returning();
		await expect(imprimer(locaux(base, { type: 'personne', id: x!.id }))).rejects.toMatchObject({ status: 403 });
	});

	it('année non publiée : rien à imprimer', async () => {
		const { base, alice, annee } = await preparer({ publiee: false });
		expect(await imprimer(locaux(base, alice))).toEqual({ publiee: false, annee, aujourdhui: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), format: 'a4' });
	});

	it('année publiée : les semaines et leur équipe numérotée, les semaines changées, les fêtes et les manœuvres ; rien de personnel', async () => {
		const { base, alice, ids, annee } = await preparer();
		const semaines: { debut: string; equipeId: number }[] = (await charger(planning, locaux(base, alice))).planning.semaines;
		const premiere = semaines[0]!.debut;
		// Une fête du centre est imposée à une autre équipe que celle de la semaine, de part et d'autre de minuit.
		const autre = ids.find((id) => id !== semaines.findLast((x) => x.debut <= `${annee}-03-07`)!.equipeId)!;
		await base.insert(semaineChangee).values({ debut: premiere, equipeId: ids[2]! });
		await base.insert(feteCentre).values({ nom: 'Sainte-Barbe', debut: `${annee}-03-07T18:00`, fin: `${annee}-03-08T02:00`, equipeId: autre, creePar: 'personne:1', creeLe: `${annee}-01-01T10:00` });
		await base.insert(manoeuvre).values([
			{ debut: `${annee}-03-08T08:30`, fin: `${annee}-03-08T12:00`, theme: 'Feux de forêt', lieu: 'Caserne', convoques: JSON.stringify([ids[3]]) },
			{ debut: `${annee}-04-12T08:30`, fin: null, theme: 'Annulée', lieu: 'Caserne', convoques: '"tous"', annuleeLe: `${annee}-01-02T10:00` }
		]);
		const data = await imprimer(locaux(base, alice), `?annee=${annee}`);
		expect(Object.keys(data).sort()).toEqual(['annee', 'aujourdhui', 'equipes', 'fetes', 'format', 'manoeuvres', 'publiee', 'semaines']);
		// A4 par défaut ; A3 par l'adresse ; un autre format n'existe pas.
		expect(data.format).toBe('a4');
		expect((await imprimer(locaux(base, alice), `?annee=${annee}&format=a3`)).format).toBe('a3');
		expect((await imprimer(locaux(base, alice), `?annee=${annee}&format=a5`)).format).toBe('a4');
		expect(data.equipes.map((e: { numero: number }) => e.numero)).toEqual([1, 2, 3, 4]);
		expect(data.equipes[0]).toEqual({ id: ids[0], numero: 1, nom: 'Équipe 1', couleur: expect.stringMatching(/^#/) });
		expect(data.semaines.length).toBeGreaterThanOrEqual(52);
		expect(data.semaines[0]).toEqual({ debut: premiere, numero: 1, equipeId: ids[2], changee: true });
		expect(data.semaines[1].changee).toBe(false);
		// Toutes les manœuvres de l'année, pas seulement celles où l'on est convoqué ; jamais les annulées.
		expect(data.manoeuvres).toEqual([{ debut: `${annee}-03-08T08:30`, theme: 'Feux de forêt', convoques: [ids[3]] }]);
		expect(data.fetes).toEqual([
			{ nom: 'Sainte-Barbe', debut: `${annee}-03-07T18:00`, fin: `${annee}-03-08T02:00`, equipeId: autre },
			{ nom: 'Garde de Noël', debut: `${annee}-12-25T12:00`, fin: null, equipeId: expect.any(Number) },
			{ nom: 'Garde du Nouvel An', debut: `${annee}-12-31T23:00`, fin: null, equipeId: expect.any(Number) }
		]);
		expect(JSON.stringify(data)).not.toMatch(/Alice|Bruno|mienne|remplac|prochaine/);
	});
});
