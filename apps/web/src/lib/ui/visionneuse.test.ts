import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { adresseDeTelechargement, AVIS_TELECHARGEMENT, glisserPermis, issueDuTelechargement, moyenDeTelecharger, pdfVise, photoVisee, retenue, sensDuGeste } from './visionneuse.ts';

// La visionneuse lit l'état de la page : une photo ouverte y est notée.
const etat = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock('$app/state', () => ({ page: etat }));
vi.mock('$app/navigation', () => ({ pushState: vi.fn() }));
const { default: Visionneuse } = await import('./Visionneuse.svelte');

const html = (state: Record<string, unknown> = {}) => {
	etat.state = state;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return render(Visionneuse as any, { props: {} }).body.replace(/<!--[^>]*-->/g, '');
};
const source = readFileSync(new URL('./Visionneuse.svelte', import.meta.url), 'utf8');
const style = source.slice(source.indexOf('<style'));

// Un lien de photo, comme dans la page : marqué, avec sa photo dedans, seul ou dans une galerie.
type Faux = { getAttribute(n: string): string | null; querySelector(): { alt: string }; closest(s: string): unknown };
const lien = (alt = 'Photo de l’écart : Radio', href = '/engins/photo/5', galerie: unknown = null): Faux => ({
	getAttribute: (n: string) => (n === 'href' ? href : null),
	querySelector: () => ({ alt }),
	closest: (s: string) => (s === '[data-galerie]' ? galerie : null)
});
const appui = (autres: Record<string, unknown> = {}, cible: unknown = lien()) => ({
	button: 0,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	altKey: false,
	defaultPrevented: false,
	target: { closest: (s: string) => (s === 'a[data-visionneuse]' ? cible : null) },
	...autres
});

describe('Visionneuse', () => {
	it('fermée : une fenêtre native vide, rien ne s’affiche', () => {
		const page = html();
		// Un nom sans « photo » : getByLabel('Photo') (le champ d'un formulaire) ne doit trouver que le champ.
		expect(page).toMatch(/<dialog class="visionneuse[^"]*"[^>]*aria-label="Image en grand"/);
		expect(page.match(/<dialog[^>]*>/)![0]).not.toMatch(/photo/i);
		expect(page).not.toMatch(/<dialog[^>]* open/);
		expect(page).not.toContain('<img');
	});

	it('ouverte : la photo entière avec son texte, et « Fermer » écrit pour les lecteurs d’écran', () => {
		const page = html({ photo: { photos: [{ src: '/engins/photo/5', alt: 'Photo de l’écart : Radio' }], index: 0 } });
		expect(page).toMatch(/<img[^>]*src="\/engins\/photo\/5"[^>]*alt="Photo de l’écart : Radio"/);
		expect(page).toMatch(/<button type="button" class="fermer[^"]*"[^>]*>[\s\S]*?<span class="masque[^"]*">Fermer<\/span><\/button>/);
		// Une seule photo : ni compteur ni flèches.
		expect(page).not.toContain('galerie-position');
		expect(page).not.toContain('Photo suivante');
	});

	it('une galerie : « 2 sur 3 » annoncé, flèches nommées, seule la photo regardée est lue', () => {
		const photos = [1, 2, 3].map((i) => ({ src: `/echanges/photo/${i}`, alt: `Photo ${i} sur 3, publiée par Alice Martin` }));
		const page = html({ photo: { photos, index: 1 } });
		expect(page).toMatch(/<p class="galerie-position[^"]*" aria-live="polite"><span class="masque[^"]*">Photo <\/span>2 sur 3<\/p>/);
		expect(page).toMatch(/<button type="button" class="galerie-fleche galerie-precedente[^"]*"[^>]*>[\s\S]*?<span class="masque[^"]*">Photo précédente<\/span>/);
		expect(page).toMatch(/<button type="button" class="galerie-fleche galerie-suivante[^"]*"[^>]*>[\s\S]*?<span class="masque[^"]*">Photo suivante<\/span>/);
		for (const p of photos) expect(page).toContain(`alt="${p.alt}"`);
		const vues = page.match(/<li class="galerie-photo[^"]*"[^>]*>/g)!;
		expect(vues).toHaveLength(3);
		expect(vues[1]).not.toMatch(/aria-hidden="true"|inert/);
		for (const i of [0, 2]) expect(vues[i]).toMatch(/aria-hidden="true"[^>]*inert|inert[^>]*aria-hidden="true"/);
		// Au bout, la flèche reste à sa place (le focus ne se perd pas) mais ne mène nulle part.
		expect(html({ photo: { photos, index: 0 } })).toMatch(/class="galerie-fleche galerie-precedente[^"]*"[^>]*aria-disabled="true"/);
		expect(html({ photo: { photos, index: 2 } })).toMatch(/class="galerie-fleche galerie-suivante[^"]*"[^>]*aria-disabled="true"/);
	});

	it('glisser, flèches et touches : un geste écrit à la main, un seul pas d’historique, sans mouvement si c’est réduit', () => {
		expect(source.match(/pushState\(/g)).toHaveLength(1);
		expect(source).not.toMatch(/replaceState|goto\(/);
		expect(source).toMatch(/onpointerdown=/);
		expect(source).toMatch(/ArrowLeft/);
		expect(source).toMatch(/ArrowRight/);
		expect(source).toMatch(/sensDuGeste\(/);
		expect(style).toMatch(/\.galerie-cadre \{[^}]*touch-action: pinch-zoom;/);
		// Le glissement entre deux photos, seulement si le mouvement n'est pas réduit.
		expect(style.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')).not.toMatch(/transition|animation/);
		expect(style).toMatch(/prefers-reduced-motion: no-preference\) \{\s*\.galerie-bande:not\(\.galerie-glisse\) \{\s*transition: transform var\(--duree-panneau\) var\(--courbe-tiroir\);/);
		// Les flèches à l'écran sur ordinateur ; au doigt, seulement quand le clavier les atteint.
		expect(style).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{\s*\.galerie-fleche:not\(:focus-visible\) \{\s*clip-path: none;/);
	});

	it('le contour de focus seulement au clavier, à l’ouverture comme au retour sur la photo', () => {
		expect(source).toMatch(/focusVisible: auClavier/);
		expect(style).toMatch(/\.au-doigt :focus-visible \{\s*outline: none;/);
		expect(style).not.toMatch(/:focus \{/);
	});

	it('la photo entière sur un fond sombre (jeton), « Fermer » en haut, de 44 px au moins', () => {
		expect(readFileSync(new URL('../../app.css', import.meta.url), 'utf8')).toMatch(/:root \{[^}]*--fond-photo: #[0-9a-f]{6};/);
		expect(style).toMatch(/\.visionneuse \{[^}]*background: var\(--fond-photo\);/);
		expect(style).toMatch(/img \{[^}]*object-fit: contain;/);
		expect(style).toMatch(/\.fermer,\s*\.galerie-fleche \{[^}]*width: var\(--cible\);[^}]*height: var\(--cible\);/);
		expect(style).toMatch(/\.fermer \{\s*top:/);
		// L'apparition est celle des fenêtres (app.css) ; le seul mouvement d'ici, le passage d'une photo à l'autre, est vérifié plus haut.
		// Ni largeur ni hauteur d'écran : la barre de défilement de l'ordinateur rognerait « Fermer ».
		expect(style).not.toMatch(/100vw|100dvh/);
		// Les couleurs en jetons, jamais écrites.
		expect(style).not.toMatch(/#[0-9a-f]{3,8}\b/i);
		expect(style).toMatch(/var\(--encre-photo\)/);
		expect(style).toMatch(/var\(--voile-photo\)/);
	});

	it('posée une fois pour toute l’appli, dans la racine', () => {
		const racine = readFileSync(new URL('../../routes/+layout.svelte', import.meta.url), 'utf8');
		expect(racine.match(/<Visionneuse \/>/g)).toHaveLength(1);
	});

	it('s’ouvre et se ferme par l’historique : retour du téléphone, Échap, appui hors de la photo', () => {
		// L'adresse entière, fragment compris (#publication-…) : fermée, la page revient à la même adresse.
		expect(source).toMatch(/pushState\(location\.href, vue \? \{ photo:[^)]*\} : \{ pdf:/);
		expect(source).toMatch(/history\.back\(\)/);
		// Deux fermetures rapprochées (double appui, Échap puis le fond) ne reculent qu'une fois : sinon on quitte la page, et l'appli sur iPhone.
		expect(source).toMatch(/if \(ferme\) return;\s*ferme = true;\s*history\.back\(\)/);
		expect(source).toMatch(/oncancel=/);
		expect(source).toMatch(/showModal\(\)/);
		// Le focus revient au lien de la photo regardée en dernier.
		expect(source).toMatch(/liens\[courant\]/);
	});
});

describe('photoVisee', () => {
	it('un appui simple sur un lien de photo : son adresse et le texte de sa photo', () => {
		expect(photoVisee(appui())).toMatchObject({ photos: [{ src: '/engins/photo/5', alt: 'Photo de l’écart : Radio' }], index: 0 });
	});

	it('Ctrl, Cmd, Maj, Alt, un autre bouton ou un appui déjà pris : le navigateur garde la main', () => {
		for (const autres of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
			expect(photoVisee(appui(autres)), JSON.stringify(autres)).toBeNull();
		}
	});

	it('un autre lien ou un appui ailleurs : rien', () => {
		expect(photoVisee(appui({}, null))).toBeNull();
		expect(photoVisee(appui({ target: null }))).toBeNull();
	});
});

describe('galerie', () => {
	it('les photos d’une même publication s’enchaînent, à partir de celle touchée', () => {
		const liens: Faux[] = [];
		const galerie = { querySelectorAll: () => liens };
		for (let i = 1; i <= 3; i++) liens.push(lien(`Photo ${i} sur 3`, `/echanges/photo/${i}`, galerie));
		const vue = photoVisee(appui({}, liens[1]));
		expect(vue).toMatchObject({ index: 1, photos: [{ src: '/echanges/photo/1', alt: 'Photo 1 sur 3' }, { src: '/echanges/photo/2' }, { src: '/echanges/photo/3' }] });
		expect(vue!.liens).toEqual(liens);
	});

	it('le geste : à gauche la suivante, à droite la précédente, vers le bas fermer ; un petit mouvement, rien', () => {
		expect(sensDuGeste(-80, 10)).toBe('suivante');
		expect(sensDuGeste(80, -10)).toBe('precedente');
		expect(sensDuGeste(10, 120)).toBe('fermer');
		expect(sensDuGeste(-30, 20)).toBeNull();
		expect(sensDuGeste(0, -150)).toBeNull();
		// L'axe dominant l'emporte : en diagonale vers le bas, on ferme seulement si l'on descend plus qu'on ne glisse.
		expect(sensDuGeste(-100, 95)).toBe('suivante');
		expect(sensDuGeste(-60, 140)).toBe('fermer');
	});

	it('au bout de la galerie, la photo résiste au doigt ; ailleurs, elle le suit', () => {
		expect(retenue(-50, 0, 3)).toBe(-50);
		expect(retenue(60, 0, 3)).toBe(20);
		expect(retenue(-60, 2, 3)).toBe(-20);
		expect(retenue(60, 0, 1)).toBe(20);
		expect(retenue(60, 1, 3)).toBe(60);
	});

	it('photo zoomée (pincement) : le doigt déplace la photo agrandie, pas la galerie', () => {
		expect(glisserPermis(undefined)).toBe(true);
		expect(glisserPermis(1)).toBe(true);
		expect(glisserPermis(1.6)).toBe(false);
	});
});

describe('glisser dans la visionneuse', () => {
	it('ignoré quand la photo est zoomée ; un second doigt (pincement) ou pointercancel annule le glisser en cours, sans changer de photo', () => {
		expect(source.match(/glisserPermis\(visualViewport\?\.scale\)/g)!.length).toBeGreaterThanOrEqual(2);
		expect(source).toMatch(/if \(!e\.isPrimary\) return annulerGlisser\(\);/);
		expect(source).toMatch(/if \(e\.type === 'pointercancel'\) return annulerGlisser\(\);/);
		expect(source).toMatch(/const annulerGlisser = \(\) => \{[^}]*depart = null;[^}]*dx = dy = 0;/);
	});

	it('toucher le compteur ne ferme pas ; un appui après un glisser n’est jamais avalé', () => {
		expect(source).toMatch(/closest\('img, button, a, \.galerie-position, \.visionneuse-etat'\)/);
		// Tout appui, où qu'il tombe, efface la trace du glisser précédent.
		expect(source).toMatch(/onpointerdown=\{\(\) => \{\s*auClavier = false;\s*vientDeGlisser = false;/);
	});
});

// La carte d'un PDF sur un mur, comme dans la page.
const cartePdf = (href: string | null = '/echanges/pdf/4', nom: string | null = 'Note de service') => ({
	getAttribute: (n: string) => (n === 'href' ? href : n === 'data-pdf' ? nom : null)
});
const appuiPdf = (autres: Record<string, unknown> = {}, cible: unknown = cartePdf()) =>
	appui({ target: { closest: (s: string) => (s === 'a[data-pdf]' ? cible : null) }, ...autres });

describe('un PDF dans la visionneuse', () => {
	it('un appui simple sur la carte : son adresse et son nom ; avec Ctrl, Cmd, Maj, Alt, le navigateur garde la main', () => {
		expect(pdfVise(appuiPdf())).toMatchObject({ pdf: { src: '/echanges/pdf/4', nom: 'Note de service' } });
		for (const autres of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
			expect(pdfVise(appuiPdf(autres)), JSON.stringify(autres)).toBeNull();
		}
		expect(pdfVise(appuiPdf({}, null))).toBeNull();
		expect(pdfVise(appuiPdf({}, cartePdf(null)))).toBeNull();
		// Une photo n'est pas un PDF.
		expect(pdfVise(appui())).toBeNull();
	});

	it('« Télécharger » : le fichier d’origine, à enregistrer', () => {
		expect(adresseDeTelechargement('/echanges/pdf/4')).toBe('/echanges/pdf/4?telecharger=1');
	});

	it('sur iPhone ou iPad, appli installée, le partage du fichier ; ailleurs, le lien de téléchargement', () => {
		const partager = () => true;
		expect(moyenDeTelecharger({ standalone: true, canShare: partager })).toBe('partage');
		// Dans Safari, il y a un retour : le téléchargement suffit.
		expect(moyenDeTelecharger({ standalone: false, canShare: partager })).toBe('lien');
		// Android, ordinateur : pas de `standalone`.
		expect(moyenDeTelecharger({ canShare: partager })).toBe('lien');
		expect(moyenDeTelecharger({})).toBe('lien');
	});

	it('« Télécharger » sur iPhone, appli installée : le partage du fichier lu, sinon un avis, jamais le lien', () => {
		const fichier = new File(['%PDF-'], 'Note.pdf', { type: 'application/pdf' });
		const iphone = (partage: boolean) => ({ standalone: true, canShare: () => partage });
		expect(issueDuTelechargement(iphone(true), fichier, false)).toBe('partage');
		expect(issueDuTelechargement(iphone(true), null, false)).toBe('pas-pret');
		// Le fichier n'a pas pu être lu : réessayer ne servirait à rien.
		expect(issueDuTelechargement(iphone(true), null, true)).toBe('introuvable');
		// Un iPhone qui ne partage pas les fichiers.
		expect(issueDuTelechargement(iphone(false), fichier, false)).toBe('impossible');
		// Ailleurs, le lien, même sans fichier lu.
		expect(issueDuTelechargement({ canShare: () => true }, null, true)).toBe('lien');
		expect(AVIS_TELECHARGEMENT['pas-pret']).toBe('Le fichier n’est pas encore prêt. Réessayez dans un instant.');
		expect(AVIS_TELECHARGEMENT.introuvable).toBe('Ce PDF ne se charge pas. Vérifiez la connexion, puis rouvrez-le.');
		expect(AVIS_TELECHARGEMENT.impossible).toBe('Ce téléphone ne peut pas l’enregistrer depuis l’appli. Ouvrez Gyro Caserne dans Safari pour le télécharger.');
	});

	it('ouverte : nommée par le PDF, une zone d’annonce née vide, « Télécharger le PDF » et « Fermer »', () => {
		const page = html({ pdf: { src: '/echanges/pdf/4', nom: 'Note de service' } });
		expect(page).toMatch(/<dialog class="visionneuse[^"]*"[^>]*aria-label="Note de service, PDF"/);
		// Remplie juste après l'ouverture (« Chargement du PDF… ») : un texte présent dès la naissance de la zone n'est pas toujours lu.
		expect(page).toMatch(/<p class="visionneuse-etat[^"]*" role="status"><\/p>/);
		expect(source).toMatch(/requestAnimationFrame\(\(\) => \(parle = true\)\)/);
		expect(source).toMatch(/chargement: 'Chargement du PDF…'/);
		// Le texte visible commence le nom accessible (règle label-content-name-mismatch).
		expect(page).toMatch(/<a class="telecharger[^"]*" href="\/echanges\/pdf\/4\?telecharger=1" download="Note de service\.pdf"[^>]*>[\s\S]*?Télécharger<span class="masque[^"]*"> le PDF<\/span><\/a>/);
		expect(page).toMatch(/<span class="masque[^"]*">Fermer<\/span>/);
		// Rien n'est encore dessiné : ni image ni compteur.
		expect(page).not.toContain('<img');
		expect(page).not.toContain('galerie-position');
		// Une photo n'a pas « Télécharger ».
		expect(html({ photo: { photos: [{ src: '/engins/photo/5', alt: 'Radio' }], index: 0 } })).not.toContain('Télécharger');
	});

	it('pages dessinées au fil de la lecture, nommées « Page 2 sur 5 », libérées hors de vue ; un échec renvoie à « Télécharger »', () => {
		expect(source).toMatch(/pagesAGarder\(/);
		expect(source).toMatch(/devicePixelRatio/);
		expect(source).toMatch(/URL\.revokeObjectURL/);
		expect(source).toMatch(/alt: `Page \$\{i \+ 1\} sur \$\{[a-z.]+\}`/);
		expect(source).toMatch(/pdf \? 'Page' : 'Photo'/);
		expect(source).toMatch(/Ce PDF ne s’affiche pas ici\. Pour le lire, appuyez sur Télécharger\./);
		// Le partage sur iPhone, jamais un téléphone bloqué : sans fichier prêt, on le dit.
		expect(source).toMatch(/issueDuTelechargement\(/);
		expect(source).toMatch(/navigator\.share\(\{ files: \[fichier!\]/);
		// Une page demandée par une visite fermée ne se dessine pas dans la suivante ; la file repart à zéro, le téléchargement s'arrête.
		expect(source).toMatch(/fileDeDessin\.then\(\(\) => dessiner\(i, moi\)\)/);
		expect(source).toMatch(/fileDeDessin = Promise\.resolve\(\);\s*arret\?\.abort\(\);/);
		// Le compteur d'un PDF, même d'une page : « 1 sur 1 ».
		expect(source).toMatch(/photos\.length > 1 \|\| \(pdf && photos\.length > 0\)/);
	});

	it('toucher « Télécharger » ou le message ne ferme pas, ne glisse pas', () => {
		expect(source).toMatch(/closest\('img, button, a, \.galerie-position, \.visionneuse-etat'\)/);
		expect(source).toMatch(/closest\('button, a'\)/);
		expect(style).toMatch(/\.telecharger \{[^}]*top:[^}]*left:/);
	});
});
