import { describe, expect, it } from 'vitest';
import { encoderMentions, mentionsDe, morceaux, texteSimple } from '../src/mentions.ts';

describe('mentions dans un texte', () => {
	it('morceaux : le texte et les mentions, dans l’ordre ; rien n’est interprété d’autre', () => {
		expect(morceaux('Merci @[Julie Martin](12) et @[tous](tous) !')).toEqual([
			{ texte: 'Merci ' },
			{ mention: 'Julie Martin', id: 12 },
			{ texte: ' et ' },
			{ mention: 'tous', id: 'tous' },
			{ texte: ' !' }
		]);
		expect(morceaux('Sans mention')).toEqual([{ texte: 'Sans mention' }]);
		expect(morceaux('<b>@[x](abc)</b> @[](3)')).toEqual([{ texte: '<b>@[x](abc)</b> @[](3)' }]);
	});

	it('mentionsDe : les identifiants une fois chacun, et @tous', () => {
		expect(mentionsDe('@[A B](3) @[C D](4) @[A B](3)')).toEqual({ ids: [3, 4], tous: false });
		expect(mentionsDe('Bonjour @[tous](tous)')).toEqual({ ids: [], tous: true });
		expect(mentionsDe('écrire à @Julie')).toEqual({ ids: [], tous: false });
	});

	it('texteSimple : « @Julie Martin » pour les notifications et les extraits ; une mention coupée en fin disparaît', () => {
		expect(texteSimple('Merci @[Julie Martin](12), @[tous](tous)')).toBe('Merci @Julie Martin, @tous');
		expect(texteSimple('Début coupé @[Julie Ma')).toBe('Début coupé');
	});

	it('encoderMentions : chaque « @Prénom Nom » choisi devient une mention, le plus long d’abord ; le reste ne bouge pas', () => {
		const choisies = [
			{ id: 3, nom: 'Julie Mar' },
			{ id: 4, nom: 'Julie Martin' },
			{ id: 'tous' as const, nom: 'tous' }
		];
		expect(encoderMentions('@Julie Martin et @Julie Mar, @tous. Écrire à julie@exemple.fr', choisies)).toBe('@[Julie Martin](4) et @[Julie Mar](3), @[tous](tous). Écrire à julie@exemple.fr');
		// Une mention retirée du texte ne compte plus ; un nom suivi d'une lettre n'est pas une mention.
		expect(encoderMentions('@Julie Martinez', [{ id: 4, nom: 'Julie Martin' }])).toBe('@Julie Martinez');
		expect(encoderMentions('Rien', [{ id: 4, nom: 'Julie Martin' }])).toBe('Rien');
		// Un nom composé n'est pas le nom court.
		expect(encoderMentions('@Julie Martin-Durand et @Julie Martin', [{ id: 4, nom: 'Julie Martin' }])).toBe('@Julie Martin-Durand et @[Julie Martin](4)');
		// Homonymes : chaque « @Julie Martin », dans l'ordre du texte, reçoit l'identifiant choisi, dans l'ordre des choix.
		const homonymes = [
			{ id: 7, nom: 'Julie Martin' },
			{ id: 3, nom: 'Julie Martin' }
		];
		expect(encoderMentions('@Julie Martin puis @Julie Martin', homonymes)).toBe('@[Julie Martin](7) puis @[Julie Martin](3)');
		expect(encoderMentions('@Julie Martin', [{ id: 3, nom: 'Julie Martin' }])).toBe('@[Julie Martin](3)');
	});
});
