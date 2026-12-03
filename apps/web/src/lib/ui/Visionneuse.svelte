<script lang="ts">
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { glisserPermis, photoVisee, retenue, sensDuGeste } from './visionneuse.ts';

	// Des photos en grand, sans quitter la page (l'appli installée sur iPhone n'a pas de retour). Posée une fois dans la racine :
	// un appui sur un lien marqué `data-visionneuse` l'ouvre, avec les autres photos de sa galerie. Sans JavaScript, le lien mène à la photo.
	// L'ouverture ajoute un seul pas à l'historique pour toute la visite : le retour du téléphone la ferme, et chaque fermeture revient de ce pas.
	let fenetre: HTMLDialogElement;
	let fermerBouton: HTMLButtonElement;
	// Les liens de la galerie sur la page : le focus revient à celui de la photo regardée en dernier.
	let liens: HTMLElement[] = [];
	// Déjà en train de fermer : un second appui ne doit pas reculer encore (on quitterait la page, et l'appli sur iPhone).
	let ferme = false;
	// Le contour de focus ne se montre qu'au clavier : ni à l'ouverture au doigt, ni au retour sur la photo.
	let auClavier = $state(false);
	const visite = $derived(page.state.photo ?? null);
	const photos = $derived(visite?.photos ?? []);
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
		if (!vue) return;
		e.preventDefault();
		liens = vue.liens as unknown as HTMLElement[];
		// Un clic sans pointeur (detail 0) vient du clavier.
		auClavier = e.detail === 0;
		// L'adresse entière : '' perdrait le fragment (#publication-…), et la fermeture ne reviendrait pas à la même adresse.
		pushState(location.href, { photo: { photos: vue.photos, index: vue.index } });
	};
	$effect(() => {
		if (visite && !fenetre.open) {
			ferme = false;
			courant = visite.index;
			dx = dy = 0;
			fenetre.showModal();
			fermerBouton.blur();
			focaliser(fermerBouton);
		} else if (!visite && fenetre.open) fenetre.close();
	});
	const fermer = () => {
		if (!page.state.photo) return fenetre.close();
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
	// Un appui hors de la photo et des boutons ferme.
	const toucher = (e: MouseEvent) => {
		if (vientDeGlisser) return void (vientDeGlisser = false);
		if (!(e.target as Element).closest('img, button, .galerie-position')) fermer();
	};
	const fermee = () => {
		focaliser(liens[courant] ?? liens[0]);
		liens = [];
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
		if (e.button !== 0 || (e.target as Element).closest('button') || !glisserPermis(visualViewport?.scale)) return;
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
</script>

<svelte:document onclickcapture={appui} />

<!-- Le clic vise le fond ; au clavier, Échap ou « Fermer ». -->
<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<dialog class="visionneuse" class:au-doigt={!auClavier} aria-label="Image en grand" bind:this={fenetre} oncancel={annuler} onclose={fermee} onclick={toucher} onkeydown={touche} onpointerdown={() => {
		auClavier = false;
		vientDeGlisser = false;
	}}>
	<!-- Glisser à gauche ou à droite change de photo ; vers le bas, ferme. -->
	<div class="galerie-cadre" onpointerdown={poser} onpointermove={bouger} onpointerup={lever} onpointercancel={lever} role="presentation">
		{#if visite}
			<ul class="galerie-bande" class:galerie-glisse={glisse} style:transform="translate3d(calc({-courant * 100}% + {dx}px), {dy}px, 0)">
				{#each photos as photo, i (photo.src)}
					<li class="galerie-photo" aria-hidden={i === courant ? undefined : 'true'} inert={i !== courant}><img src={photo.src} alt={photo.alt} draggable="false" /></li>
				{/each}
			</ul>
		{/if}
	</div>
	{#if photos.length > 1}
		<p class="galerie-position" aria-live="polite"><span class="masque">{'Photo '}</span>{courant + 1} sur {photos.length}</p>
		<button type="button" class="galerie-fleche galerie-precedente" aria-disabled={courant === 0} onclick={() => aller(courant - 1)}
			><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg><span class="masque">Photo précédente</span></button
		>
		<button type="button" class="galerie-fleche galerie-suivante" aria-disabled={courant === photos.length - 1} onclick={() => aller(courant + 1)}
			><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg><span class="masque">Photo suivante</span></button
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
	.fermer:focus-visible,
	.galerie-fleche:focus-visible {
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
