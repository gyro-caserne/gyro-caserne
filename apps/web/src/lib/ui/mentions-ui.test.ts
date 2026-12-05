import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ChampMentions from './ChampMentions.svelte';
import TexteMentions from './TexteMentions.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rendu = (composant: any, props: Record<string, unknown>) => render(composant, { props }).body.replace(/<!--[^>]*-->/g, '');

describe('mentions à l’écran', () => {
	it('le texte : « @Julie Martin » mis en valeur, le reste tel quel ; une mention ne fait jamais passer de HTML', () => {
		expect(rendu(TexteMentions, { texte: 'Merci @[Julie Martin](12) !' })).toMatch(/^Merci <span class="texte-mention[^"]*">@Julie Martin<\/span> !$/);
		const piege = rendu(TexteMentions, { texte: '<img src=x onerror=alert(1)> @[<b>Chef</b>](3)' });
		expect(piege).not.toContain('<img');
		expect(piege).not.toContain('<b>');
		expect(piege).toContain('&lt;img src=x onerror=alert(1)>');
		expect(piege).toMatch(/<span class="texte-mention[^"]*">@&lt;b>Chef&lt;\/b><\/span>/);
	});

	it('la zone de texte : liste de suggestions reliée (aria-controls), fermée au départ ; le champ « mentions » part avec le formulaire', () => {
		const html = rendu(ChampMentions, { id: 'texte-commentaire', mur: 'vie', maxlength: 2000, requis: true, decrit: 'texte-commentaire-compteur', valeur: 'Merci @Julie Martin', choisies: [{ id: 12, nom: 'Julie Martin' }, { id: 4, nom: 'Marc Petit' }] });
		expect(html).toMatch(/<textarea[^>]*id="texte-commentaire"[^>]*name="texte"/);
		expect(html).toMatch(/<textarea[^>]*aria-describedby="texte-commentaire-compteur texte-commentaire-mentions-aide"/);
		expect(html).toMatch(/<textarea[^>]*aria-autocomplete="list"[^>]*aria-controls="texte-commentaire-suggestions"/);
		expect(html).not.toContain('aria-activedescendant');
		expect(html).toMatch(/<ul id="texte-commentaire-suggestions"[^>]*role="listbox"[^>]*aria-label="Personnes à mentionner"[^>]*hidden/);
		expect(html).toContain('Tapez @ pour mentionner un collègue.');
		// Seule la mention encore écrite part.
		// Sans mur (une personne d'un profil extérieur) : une zone de texte simple, sans liste.
		const simple = rendu(ChampMentions, { id: 'texte-commentaire', mur: null, maxlength: 2000 });
		expect(simple).not.toContain('role="listbox"');
		expect(simple).not.toContain('aria-autocomplete');
		expect(simple).not.toContain('Tapez @');
		expect(html).toContain(`<input type="hidden" name="mentions" value="${JSON.stringify([{ id: 12, nom: 'Julie Martin' }]).replaceAll('"', '&quot;')}"`);
	});
});
