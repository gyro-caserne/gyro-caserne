import { describe, expect, it } from 'vitest';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { publier } from '@gyro-caserne/socle';
import { locaux, preparer } from '../../de-test.ts';
import { dispositionPdf } from '#lib/server/disposition-pdf.ts';
import { GET } from './+server';
import { GET as apercu } from './apercu/+server';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const appeler = (get: unknown, locals: unknown, id: number | string, recherche = '') =>
	(get as any)({ locals, params: { id: String(id) }, url: new URL(`http://localhost/echanges/pdf/${id}${recherche}`) });

const fichierPdf = () => {
	const o = new Uint8Array(1200);
	o.set(new TextEncoder().encode('%PDF-1.7\n'));
	return o;
};
const jpeg = () => {
	const o = new Uint8Array(300);
	o.set([0xff, 0xd8, 0xff, 0xe0]);
	return o;
};

describe('PDF d’une publication', () => {
	it('servi tel quel, à lire ou à télécharger, à qui lit le mur seulement', async () => {
		const { base, chef, alice, bruno, e1 } = await preparer();
		const id = await publier(base, base.photos, chef, `equipe:${e1.id}`, { type: 'message', texte: 'Note', pdf: { nom: 'Note de service.pdf', donnees: fichierPdf(), pages: 2, apercu: { type: 'image/jpeg', donnees: jpeg() } } }, maintenantParis());
		const reponse: Response = await appeler(GET, locaux(base, alice), id);
		expect(reponse.headers.get('content-type')).toBe('application/pdf');
		expect(reponse.headers.get('content-disposition')).toBe(`inline; filename="Note de service.pdf"; filename*=UTF-8''Note%20de%20service.pdf`);
		expect(reponse.headers.get('cache-control')).toBe('private, max-age=3600');
		expect(reponse.headers.get('x-content-type-options')).toBe('nosniff');
		expect(new Uint8Array(await reponse.arrayBuffer())).toEqual(fichierPdf());
		// « Télécharger » de la visionneuse : le même fichier, à enregistrer.
		const fichier: Response = await appeler(GET, locaux(base, alice), id, '?telecharger=1');
		expect(fichier.headers.get('content-disposition')).toBe(`attachment; filename="Note de service.pdf"; filename*=UTF-8''Note%20de%20service.pdf`);
		expect(fichier.headers.get('content-type')).toBe('application/pdf');
		expect(new Uint8Array(await fichier.arrayBuffer())).toEqual(fichierPdf());
		await expect(appeler(GET, locaux(base, bruno), id, '?telecharger=1')).rejects.toMatchObject({ status: 403 });
		const image: Response = await appeler(apercu, locaux(base, alice), id);
		expect(image.headers.get('content-type')).toBe('image/jpeg');
		expect((await image.arrayBuffer()).byteLength).toBe(300);
		// Bruno ne voit pas le mur de l'équipe 1.
		await expect(appeler(GET, locaux(base, bruno), id)).rejects.toMatchObject({ status: 403 });
		await expect(appeler(apercu, locaux(base, bruno), id)).rejects.toMatchObject({ status: 403 });
	});

	it('connexion requise ; identifiant illisible, publication sans PDF ou inconnue : introuvable', async () => {
		const { base, alice } = await preparer();
		const sans = await publier(base, base.photos, alice, 'vie', { type: 'message', texte: 'Sans PDF' }, maintenantParis());
		for (const get of [GET, apercu]) {
			await expect(appeler(get, { acteur: null }, 1)).rejects.toMatchObject({ status: 401 });
			await expect(appeler(get, locaux(base, alice), 'abc')).rejects.toMatchObject({ status: 404 });
			await expect(appeler(get, locaux(base, alice), sans)).rejects.toMatchObject({ status: 404 });
			await expect(appeler(get, locaux(base, alice), 9999)).rejects.toMatchObject({ status: 404 });
		}
	});

	it('le nom du fichier : accents gardés en UTF-8, remplacés dans la forme simple', () => {
		expect(dispositionPdf('Réunion (n°2)')).toBe(`inline; filename="Reunion (n_2).pdf"; filename*=UTF-8''R%C3%A9union%20%28n%C2%B02%29.pdf`);
		expect(dispositionPdf('Réunion (n°2)', 'attachment')).toBe(`attachment; filename="Reunion (n_2).pdf"; filename*=UTF-8''R%C3%A9union%20%28n%C2%B02%29.pdf`);
	});
});
