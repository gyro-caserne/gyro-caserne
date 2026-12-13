import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { Besoin } from '@gyro-caserne/socle';

vi.mock('$app/forms', () => ({ enhance: () => ({}) }));
const { default: Besoins } = await import('./Besoins.svelte');

const besoin = (b: Partial<Besoin> = {}): Besoin => ({
	debut: '2026-12-04T18:00',
	fin: '2026-12-05T06:00',
	arme: false,
	tranche: { debut: '2026-12-04T18:00', fin: '2026-12-05T06:00' },
	manque: ['ca1'],
	chef: false,
	peutVenir: false,
	polyvalent: false,
	demande: null,
	mien: null,
	renforts: [],
	...b
});
const texte = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('la carte « Gardes à armer »', () => {
	it('la garde, les heures et ce qui manque ; « Je peux venir » pour qui peut venir', () => {
		const { body } = render(Besoins, { props: { besoins: [besoin({ peutVenir: true })] } });
		expect(texte(body)).toContain('Gardes à armer 1');
		expect(texte(body)).toContain('Nuit du vendredi 4 décembre');
		expect(texte(body)).toContain('De 18 h à 6 h, il manque un CA 1 agrès');
		expect(body).toContain('action="?/peuxVenir"');
		expect(body).toContain('value="2026-12-04T18:00"');
		expect(body).not.toMatch(/·|—/);
	});

	it('le renfort polyvalent rejoint la garde, sans proposer de venir', () => {
		const { body } = render(Besoins, { props: { besoins: [besoin({ peutVenir: true, polyvalent: true })] } });
		expect(body).toContain('href="/remplacements/rejoindre?garde=2026-12-04T18:00"');
		expect(texte(body)).toContain('Rejoindre cette garde');
		expect(body).not.toContain('action="?/peuxVenir"');
	});

	it('une demande qui la couvre : le lien vers elle ; le chef voit les renforts à confirmer, nommés pour les lecteurs d’écran', () => {
		const { body } = render(Besoins, { props: { besoins: [besoin({ chef: true, demande: 12, renforts: [{ id: 3, personneId: 9, etat: 'propose', nom: 'Chloé Martin' }] })] } });
		expect(body).toContain('href="/remplacements/12"');
		expect(texte(body)).toContain('Chloé Martin peut venir.');
		expect(texte(body)).toContain('Confirmer le renfort de Chloé Martin');
		expect(texte(body)).toContain('Décliner le renfort de Chloé Martin');
	});

	it('mon renfort : proposé puis confirmé, « Ne plus venir » ; armé, sans signe d’alerte ; le retour du geste', () => {
		const { body } = render(Besoins, { props: { besoins: [besoin({ arme: true, mien: { id: 3, personneId: 9, etat: 'confirme', nom: 'Moi' } })], retour: { cible: 'garde', succes: 'Renfort confirmé.' } } });
		expect(texte(body)).toContain('De 18 h à 6 h, vous venez en renfort');
		expect(body).toContain('action="?/retirerRenfort"');
		expect(texte(body)).toContain('Renfort confirmé.');
		expect(texte(body)).not.toContain('Gardes à armer 1');
	});

	it('la dernière carte disparue, le message de réussite reste', () => {
		const { body } = render(Besoins, { props: { besoins: [], retour: { cible: 'garde', succes: 'Renfort confirmé. L’agent est prévenu.' } } });
		expect(texte(body)).toContain('Renfort confirmé. L’agent est prévenu.');
		expect(texte(body)).not.toContain('Gardes à armer');
	});

	it('rien à faire : rien d’affiché', () => {
		expect(texte(render(Besoins, { props: { besoins: [] } }).body).trim()).toBe('');
	});
});
