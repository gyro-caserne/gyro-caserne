<script lang="ts">
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { ouvrirPdf, pagesAGarder, type DocumentPdf } from '#lib/murs/visionner-pdf.ts';
	import { adresseDeTelechargement, AVIS_TELECHARGEMENT, glisserPermis, INTROUVABLE, issueDuTelechargement, pdfVise, photoVisee, retenue, sensDuGeste } from './visionneuse.ts';

	// Des photos ou un PDF en grand, sans quitter la page (l'appli installée sur iPhone n'a pas de retour). Posée une fois dans la racine :
	// un appui sur un lien marqué `data-visionneuse` l'ouvre, avec les autres photos de sa galerie ; sur un lien `data-pdf`, avec les pages du PDF.
	// Sans JavaScript, le lien mène au fichier.
	// L'ouverture ajoute un seul pas à l'historique pour toute la visite : le retour du téléphone la ferme, et chaque fermeture revient de ce pas.
	let fenetre: HTMLDialogElement;
	let fermerBouton: HTMLButtonElement;
	let bande = $state<HTMLElement>();
	// Les liens de la galerie sur la page : le focus revient à celui de la photo regardée en dernier.
	let liens: HTMLElement[] = [];
	// Déjà en train de fermer : un second appui ne doit pas reculer encore (on quitterait la page, et l'appli sur iPhone).
	let ferme = false;
	// Le contour de focus ne se montre qu'au clavier : ni à l'ouverture au doigt, ni au retour sur la photo.
	let auClavier = $state(false);
	const visite = $derived(page.state.photo ?? null);
	const pdf = $derived(page.state.pdf ?? null);
	// Les pages du PDF, dessinées au fil de la lecture : une adresse vide tant qu'elle ne l'est pas, ou plus.
	let pages = $state<{ src: string; alt: string }[]>([]);
	// `introuvable` : le fichier n'a pas pu être lu (réseau) ; `echec` : lu, mais pdf.js ne l'affiche pas.
	let etatPdf = $state<'chargement' | 'pret' | 'echec' | 'introuvable'>('chargement');
	let avis = $state('');
	// La zone d'annonce naît vide, puis se remplit : son texte est alors lu.
	let parle = $state(false);
	const photos = $derived(pdf ? pages : (visite?.photos ?? []));
	let courant = $state(untrack(() => page.state.photo?.index ?? 0));

	// Le doigt posé : son départ ; l'axe est choisi au premier vrai mouvement, puis la photo le suit.
	let depart: { x: number; y: number } | null = null;
	let axe: 'x' | 'y' | null = null;
	let dx = $state(0);
	let dy = $state(0);
	let glisse = $state(false);
	// Un glisser se termine par un clic : il ne doit pas fermer.
	let vientDeGlisser = false;

	const focaliser = (el: HTMLElement | undefined) => el?.focus({ focusVisible: auClavier } as FocusOptions);

	// Avant SvelteKit (phase de capture) : le lien ne doit pas être suivi.
	const appui = (e: MouseEvent) => {
		const vue = photoVisee(e);
		const lu = vue ? null : pdfVise(e);
		if (!vue && !lu) return;
		e.preventDefault();
		liens = (vue ? vue.liens : [lu!.lien]) as unknown as HTMLElement[];
		// Un clic sans pointeur (detail 0) vient du clavier.
		auClavier = e.detail === 0;
		// L'adresse entière : '' perdrait le fragment (#publication-…), et la fermeture ne reviendrait pas à la même adresse.
		pushState(location.href, vue ? { photo: { photos: vue.photos, index: vue.index } } : { pdf: lu!.pdf });
	};
	$effect(() => {
		if ((visite || pdf) && !fenetre.open) {
			ferme = false;
			courant = visite?.index ?? 0;
			dx = dy = 0;
			if (pdf) {
				parle = false;
				requestAnimationFrame(() => (parle = true));
				untrack(() => void charger(pdf));
			}
			fenetre.showModal();
			fermerBouton.blur();
			focaliser(fermerBouton);
		} else if (!visite && !pdf && fenetre.open) fenetre.close();
	});
	const fermer = () => {
		if (!page.state.photo && !page.state.pdf) return fenetre.close();
		if (ferme) return;
		ferme = true;
		history.back();
	};
	// Échap : on passe aussi par l'historique.
	const annuler = (e: Event) => {
		e.preventDefault();
		fermer();
	};
	const aller = (i: number) => {
		if (i >= 0 && i < photos.length) courant = i;
	};
	const touche = (e: KeyboardEvent) => {
		auClavier = true;
		if (e.key === 'ArrowLeft') aller(courant - 1);
		else if (e.key === 'ArrowRight') aller(courant + 1);
	};
	// Un appui hors de la photo, des boutons et du message ferme.
	const toucher = (e: MouseEvent) => {
		if (vientDeGlisser) return void (vientDeGlisser = false);
		if (!(e.target as Element).closest('img, button, a, .galerie-position, .visionneuse-etat')) fermer();
	};
	const fermee = () => {
		oublierPdf();
		focaliser(liens[courant] ?? liens[0]);
		liens = [];
	};

	// Le PDF : lu une fois (gardé pour « Télécharger »), ouvert par pdf.js, puis dessiné page par page.
	// Un jeton par ouverture : ce qui arrive d'une visite déjà fermée est jeté.
	let jeton = 0;
	let documentPdf: DocumentPdf | null = null;
	let fichier: File | null = null;
	let minuteur: ReturnType<typeof setTimeout> | undefined;
	let fileDeDessin = Promise.resolve();
	let arret: AbortController | null = null;
	const enCours = new Set<number>();
	// Au-delà, on le dit ; s'il arrive plus tard, il s'affiche quand même.
	const DELAI = 15_000;

	async function charger(v: { src: string; nom: string }) {
		const moi = ++jeton;
		etatPdf = 'chargement';
		minuteur = setTimeout(() => {
			if (moi === jeton && etatPdf === 'chargement') etatPdf = fichier ? 'echec' : 'introuvable';
		}, DELAI);
		arret = new AbortController();
		try {
			const reponse = await fetch(v.src, { signal: arret.signal });
			if (!reponse.ok) throw new Error(`PDF ${reponse.status}`);
			const octets = new Uint8Array(await reponse.arrayBuffer());
			if (moi !== jeton) return;
			// Une copie : pdf.js garde les octets qu'on lui donne.
			fichier = new File([octets], `${v.nom}.pdf`, { type: 'application/pdf' });
			avis = '';
			const ouvert = await ouvrirPdf(octets);
			if (moi !== jeton) return void ouvert.fermer();
			documentPdf = ouvert;
			pages = Array.from({ length: ouvert.total }, (_, i) => ({ src: '', alt: `Page ${i + 1} sur ${ouvert.total}` }));
			etatPdf = 'pret';
		} catch {
			if (moi === jeton) etatPdf = fichier ? 'echec' : 'introuvable';
		}
	}

	// La page vue et ses voisines, dessinées l'une après l'autre ; les autres libérées.
	$effect(() => {
		if (pdf && etatPdf === 'pret') {
			const vue = courant;
			untrack(() => dessinerAutour(vue));
		}
	});
	function dessinerAutour(vue: number) {
		const garder = pagesAGarder(vue, pages.length);
		pages.forEach((p, i) => {
			if (p.src && !garder.includes(i)) {
				URL.revokeObjectURL(p.src);
				p.src = '';
			}
		});
		for (const i of garder) {
			if (pages[i]!.src || enCours.has(i)) continue;
			enCours.add(i);
			const moi = jeton;
			fileDeDessin = fileDeDessin.then(() => dessiner(i, moi));
		}
	}
	// `moi` : la visite qui l'a demandée ; une autre visite l'ignore.
	async function dessiner(i: number, moi: number) {
		const encore = () => moi === jeton && pagesAGarder(courant, pages.length).includes(i);
		try {
			if (!documentPdf || !encore()) return;
			const image = await documentPdf.dessiner(i, cadreDePage(), devicePixelRatio);
			if (encore() && !pages[i]!.src) pages[i]!.src = URL.createObjectURL(image);
		} catch {
			if (moi === jeton) etatPdf = 'echec';
		} finally {
			if (moi === jeton) enCours.delete(i);
		}
	}
	// La place d'une page à l'écran, sous les boutons.
	function cadreDePage() {
		const li = bande?.querySelector('li');
		if (!li) return { largeur: innerWidth, hauteur: innerHeight };
		const s = getComputedStyle(li);
		const px = (v: string) => parseFloat(v) || 0;
		return { largeur: li.clientWidth - px(s.paddingLeft) - px(s.paddingRight), hauteur: li.clientHeight - px(s.paddingTop) - px(s.paddingBottom) };
	}
	function oublierPdf() {
		jeton++;
		clearTimeout(minuteur);
		enCours.clear();
		fileDeDessin = Promise.resolve();
		arret?.abort();
		arret = null;
		for (const p of pages) if (p.src) URL.revokeObjectURL(p.src);
		pages = [];
		void documentPdf?.fermer();
		documentPdf = null;
		fichier = null;
		avis = '';
	}

	// Sur iPhone, appli installée : le partage du fichier, jamais un téléchargement sans retour. Ailleurs, le lien fait le reste.
	const telecharger = (e: MouseEvent) => {
		const issue = issueDuTelechargement(navigator as Navigator & { standalone?: boolean }, fichier, etatPdf === 'introuvable');
		if (issue === 'lien') return;
		e.preventDefault();
		if (issue !== 'partage') return void (avis = AVIS_TELECHARGEMENT[issue]);
		avis = '';
		// Partage annulé : rien à dire.
		navigator.share({ files: [fichier!], title: pdf?.nom }).catch(() => {});
	};

	// Le glisser en cours s'arrête là, sans changer de photo.
	const annulerGlisser = () => {
		depart = null;
		axe = null;
		glisse = false;
		dx = dy = 0;
	};
	const poser = (e: PointerEvent) => {
		// Un second doigt : c'est un pincement, pas un glisser.
		if (!e.isPrimary) return annulerGlisser();
		if (e.button !== 0 || (e.target as Element).closest('button, a') || !glisserPermis(visualViewport?.scale)) return;
		depart = { x: e.clientX, y: e.clientY };
		axe = null;
	};
	const bouger = (e: PointerEvent) => {
		if (!depart || !e.isPrimary) return;
		if (!glisserPermis(visualViewport?.scale)) return annulerGlisser();
		const x = e.clientX - depart.x;
		const y = e.clientY - depart.y;
		if (!axe) {
			if (Math.hypot(x, y) < 8) return;
			axe = Math.abs(x) >= Math.abs(y) ? 'x' : 'y';
			glisse = true;
			(e.currentTarget as Element).setPointerCapture(e.pointerId);
		}
		if (axe === 'x') dx = retenue(x, courant, photos.length);
		else dy = Math.max(0, y);
	};
	const lever = (e: PointerEvent) => {
		if (!depart || !e.isPrimary) return;
		if (e.type === 'pointercancel') return annulerGlisser();
		const vers = axe;
		depart = null;
		glisse = false;
		if (!vers) return;
		vientDeGlisser = true;
		const sens = sensDuGeste(vers === 'x' ? dx : 0, vers === 'y' ? dy : 0);
		if (sens === 'fermer') return fermer();
		if (sens === 'suivante') aller(courant + 1);
		else if (sens === 'precedente') aller(courant - 1);
		dx = dy = 0;
	};
	const chose = $derived(pdf ? 'Page' : 'Photo');
	// Seuls le chargement, l'échec et l'avis de « Télécharger » parlent : une page voisine se dessine sans rien dire.
	const message = $derived(
		!pdf || !parle
			? ''
			: avis || { chargement: 'Chargement du PDF…', echec: 'Ce PDF ne s’affiche pas ici. Pour le lire, appuyez sur Télécharger.', introuvable: INTROUVABLE, pret: '' }[etatPdf]
	);
</script>

<svelte:document onclickcapture={appui} />

<!-- Le clic vise le fond ; au clavier, Échap ou « Fermer ». -->
<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<dialog class="visionneuse" class:au-doigt={!auClavier} aria-label={pdf ? `${pdf.nom}, PDF` : 'Image en grand'} bind:this={fenetre} oncancel={annuler} onclose={fermee} onclick={toucher} onkeydown={touche} onpointerdown={() => {
		auClavier = false;
		vientDeGlisser = false;
	}}>
	<!-- Glisser à gauche ou à droite change de photo ; vers le bas, ferme. -->
	<div class="galerie-cadre" onpointerdown={poser} onpointermove={bouger} onpointerup={lever} onpointercancel={lever} role="presentation">
		{#if visite || pdf}
			<ul class="galerie-bande" class:galerie-glisse={glisse} bind:this={bande} style:transform="translate3d(calc({-courant * 100}% + {dx}px), {dy}px, 0)">
				{#each photos as photo, i (i)}
					<li class="galerie-photo" aria-hidden={i === courant ? undefined : 'true'} inert={i !== courant}>{#if photo.src}<img src={photo.src} alt={photo.alt} draggable="false" />{/if}</li>
				{/each}
			</ul>
		{/if}
	</div>
	{#if pdf}
		<!-- Présente dès l'ouverture, vide, puis remplie : le texte est annoncé. -->
		<p class="visionneuse-etat" class:vide={!message} role="status">{message}</p>
	{/if}
	{#if photos.length > 1 || (pdf && photos.length > 0)}
		<p class="galerie-position" aria-live="polite"><span class="masque">{`${chose} `}</span>{courant + 1} sur {photos.length}</p>
	{/if}
	{#if photos.length > 1}
		<button type="button" class="galerie-fleche galerie-precedente" aria-disabled={courant === 0} onclick={() => aller(courant - 1)}
			><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg><span class="masque">{chose} précédente</span></button
		>
		<button type="button" class="galerie-fleche galerie-suivante" aria-disabled={courant === photos.length - 1} onclick={() => aller(courant + 1)}
			><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg><span class="masque">{chose} suivante</span></button
		>
	{/if}
	{#if pdf}
		<a class="telecharger" href={adresseDeTelechargement(pdf.src)} download="{pdf.nom}.pdf" onclick={telecharger}
			><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>Télécharger<span class="masque">{' le PDF'}</span></a
		>
	{/if}
	<button type="button" class="fermer" bind:this={fermerBouton} onclick={fermer}
		><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg><span class="masque">Fermer</span></button
	>
</dialog>

<style>
	.visionneuse {
		position: fixed;
		inset: 0;
		width: auto;
		height: auto;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: none;
		overflow: hidden;
		background: var(--fond-photo);
		color: var(--encre-photo);
	}
	.visionneuse:not([open]) {
		display: none;
	}
	.visionneuse::backdrop {
		background: var(--fond-photo);
	}
	/* Le doigt garde la main sur la photo (le zoom à deux doigts reste au navigateur). */
	.galerie-cadre {
		width: 100%;
		height: 100%;
		touch-action: pinch-zoom;
		user-select: none;
	}
	.galerie-bande {
		height: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
	}
	.galerie-photo {
		flex: 0 0 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: calc(var(--cible) + var(--espace-16) + env(safe-area-inset-top)) var(--espace-8) calc(var(--cible) + var(--espace-16) + env(safe-area-inset-bottom));
		box-sizing: border-box;
	}
	img {
		display: block;
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}
	.fermer,
	.galerie-fleche {
		position: absolute;
		width: var(--cible);
		height: var(--cible);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--encre-photo) 40%, transparent);
		border-radius: var(--rayon-bouton);
		background: var(--voile-photo);
		color: var(--encre-photo);
		cursor: pointer;
	}
	.fermer {
		top: calc(var(--espace-8) + env(safe-area-inset-top));
		right: var(--espace-8);
	}
	.galerie-fleche {
		top: 50%;
		translate: 0 -50%;
	}
	.galerie-precedente {
		left: var(--espace-8);
	}
	.galerie-suivante {
		right: var(--espace-8);
	}
	.galerie-fleche[aria-disabled='true'] {
		opacity: 0.4;
		cursor: default;
	}
	/* Au doigt, on glisse : les flèches ne se voient qu'atteintes au clavier (ou par un lecteur d'écran). */
	.galerie-fleche:not(:focus-visible) {
		clip-path: inset(50%);
	}
	@media (hover: hover) and (pointer: fine) {
		.galerie-fleche:not(:focus-visible) {
			clip-path: none;
		}
	}
	.galerie-position {
		position: absolute;
		left: 50%;
		bottom: calc(var(--espace-16) + env(safe-area-inset-bottom));
		translate: -50% 0;
		margin: 0;
		padding: var(--espace-4) var(--espace-12);
		border-radius: var(--rayon-bouton);
		background: var(--voile-photo);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	/* « Télécharger », en haut à gauche, face à « Fermer ». */
	.telecharger {
		position: absolute;
		top: calc(var(--espace-8) + env(safe-area-inset-top));
		left: var(--espace-8);
		min-height: var(--cible);
		display: inline-flex;
		align-items: center;
		gap: var(--espace-8);
		padding: 0 var(--espace-12);
		box-sizing: border-box;
		border: 1px solid color-mix(in srgb, var(--encre-photo) 40%, transparent);
		border-radius: var(--rayon-bouton);
		background: var(--voile-photo);
		color: var(--encre-photo);
		font-weight: 600;
		text-decoration: none;
	}
	/* « Chargement du PDF… » ou l'échec, au milieu, immobile. Vide, il reste là pour annoncer la suite. */
	.visionneuse-etat {
		position: absolute;
		top: 50%;
		left: 50%;
		translate: -50% -50%;
		width: max-content;
		max-width: calc(100% - 2 * var(--espace-16));
		box-sizing: border-box;
		margin: 0;
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-bouton);
		background: var(--voile-photo);
		text-align: center;
	}
	.visionneuse-etat.vide {
		padding: 0;
		background: none;
	}
	.fermer:focus-visible,
	.galerie-fleche:focus-visible,
	.telecharger:focus-visible {
		outline: 3px solid var(--entete-focus);
		outline-offset: 2px;
	}
	/* Ouverte au doigt : aucun contour, même là où le navigateur en met un d'office. */
	.au-doigt :focus-visible {
		outline: none;
	}
	@media (prefers-reduced-motion: no-preference) {
		.galerie-bande:not(.galerie-glisse) {
			transition: transform var(--duree-panneau) var(--courbe-tiroir);
		}
	}
</style>
