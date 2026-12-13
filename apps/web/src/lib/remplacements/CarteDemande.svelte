<script lang="ts">
	import type { VueDemande } from '@gyro-caserne/socle';
	import { texteDemande } from '@gyro-caserne/socle';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import Pastille from '../ui/Pastille.svelte';
	import Compteur from '../ui/Compteur.svelte';
	import { ETATS, majuscule, suite, titreDemande } from './textes.ts';

	// Une demande : qui, quoi, son état écrit, ce qui reste à faire, et les gestes permis à l'agent.
	// `detail` : le titre mène à sa page, et toute la demande avec (les gestes restent au-dessus). `ligne` : une ligne de la carte d'une liste.
	// `partie` : sur la page de la demande, le choix d'une partie, déplié sous les gestes (d'emblée si `partieOuverte`).
	let {
		v,
		detail = true,
		niveau = 3,
		ligne = false,
		partie,
		partieOuverte = false
	}: { v: VueDemande; detail?: boolean; niveau?: 2 | 3; ligne?: boolean; partie?: Snippet; partieOuverte?: boolean } = $props();
	const etat = $derived(ETATS[v.etat]);
	const quoi = $derived(
		v.auChef
			? majuscule(v.texte)
			: v.genre === 'manoeuvre'
			? `Manœuvre « ${v.manoeuvre?.theme ?? ''} » contre « ${v.manoeuvreCible?.theme ?? ''} »`
			: v.genre === 'echange'
				? `${majuscule(texteDemande(v.periodes))}, contre ${texteDemande(v.periodesCible)}`
				: majuscule(v.texte)
	);
	const reste = $derived(suite(v));
	const qui = $derived(v.demandeur.prenom ? `${v.demandeur.prenom} ${v.demandeur.nom}` : v.demandeur.nom);
	// Le motif d'un refus, pour son compteur.
	let motif = $state('');
	// Sans JavaScript, « Une partie » est un lien qui recharge la page dépliée ; avec, un bouton qui déplie sur place.
	let ouverte = $state(untrack(() => partieOuverte));
	let monte = $state(false);
	onMount(() => (monte = true));
	const unePartie = $derived(v.gestes.prendrePartie && (detail || partie !== undefined));
</script>

<article class="carte" class:ligne id="demande-{v.id}" aria-labelledby="demande-{v.id}-titre">
	<div class="haut">
		<svelte:element this={`h${niveau}`} id="demande-{v.id}-titre" class="titre"
			>{#if detail}<a class="etire" href="/remplacements/{v.id}">{titreDemande(v)}<span class="masque">{` : ${v.texte}`}</span></a>{:else}{titreDemande(v)}{/if}</svelte:element
		>
		<Pastille ton={etat.ton}>{etat.libelle}</Pastille>
	</div>
	<p class="quoi">{quoi}</p>
	{#if v.moi !== 'demandeur' && v.genre === 'remplacement'}<p class="doux">Astreinte de {qui}</p>{/if}
	{#if v.mot}<p class="mot">« {v.mot} »</p>{/if}
	<!-- Sur la page d'un court refusé, la frise dit déjà par qui. -->
	<!-- Une demande au chef : son motif (vu du seul agent et des chefs), puis le mot du chef qui a refusé. -->
	{#if v.raison}<p class="motif">Motif : {v.raison}</p>{/if}
	{#if v.motif && v.auChef && v.etat === 'refusee'}<p class="motif">Réponse du chef : {v.motif}</p>
	{:else if v.auChef}<!-- Revenu finalement : la frise le dit. -->
	{:else if v.motif && v.etat !== 'conclue' && (detail || !v.court)}<p class="motif">Motif : {v.motif}</p>{/if}
	{#if reste}<p class="suite">{reste}</p>{/if}
	{#if v.gestes.prendrePartie && !v.gestes.accepter && v.partage}<p class="doux">Vous êtes libre {texteDemande(v.partage.libresPourMoi, true)}.</p>{/if}
	{#if v.gestes.accepter && v.manquePourMoi.length > 0}
		<p class="avertissement"><strong>Attention :</strong> il vous manque {v.manquePourMoi.join(', ')}. {v.court ? 'Si vous acceptez, le chef de garde en est prévenu et peut refuser jusqu’au début.' : 'Si vous acceptez, le chef de garde devra valider.'}</p>
	{/if}

	{#if Object.values(v.gestes).some(Boolean)}
		<div class="gestes">
			{#if v.gestes.accepter}
				<form method="POST" action="?/accepter" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton principal">Accepter<span class="masque">{` : ${titreDemande(v)}, ${v.texte}`}</span></button>
				</form>
			{/if}
			{#if unePartie && partie && monte}
				<button type="button" class="bouton {v.gestes.accepter ? 'secondaire' : 'principal'}" aria-expanded={ouverte ? 'true' : 'false'} aria-controls="partie" onclick={() => (ouverte = !ouverte)}>Une partie<span class="masque">{` : ${titreDemande(v)}, ${v.texte}`}</span></button>
			{:else if unePartie}
				<a class="bouton {v.gestes.accepter ? 'secondaire' : 'principal'}" href="/remplacements/{v.id}?partie#partie">Une partie<span class="masque">{` : ${titreDemande(v)}, ${v.texte}`}</span></a>
			{/if}
			{#if v.gestes.refuser}
				<form method="POST" action="?/refuser" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton secondaire">Refuser<span class="masque">{` : ${titreDemande(v)}, ${v.texte}`}</span></button>
				</form>
			{/if}
			{#if v.gestes.valider}
				<form method="POST" action="?/valider" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton principal">{v.auChef ? 'Accepter' : 'Valider'}<span class="masque">{` : ${titreDemande(v)}, ${v.texte}`}</span></button>
				</form>
				<details class="plus">
					<summary class="bouton secondaire">Refuser<span class="masque">{` : ${titreDemande(v)}, ${v.texte}`}</span></summary>
					<form method="POST" action="?/refuserValidation" use:enhance>
						<input type="hidden" name="id" value={v.id} />
						<label for="motif-{v.id}">{v.auChef ? `Un mot pour ${v.demandeur.prenom} (facultatif)` : 'Motif (facultatif), envoyé aux deux agents'}</label>
						<textarea id="motif-{v.id}" name="motif" maxlength="200" rows="2" aria-describedby="motif-{v.id}-compteur" bind:value={motif}></textarea>
						<Compteur id="motif-{v.id}-compteur" valeur={motif} max={200} />
						<button type="submit" class="bouton danger">{v.auChef ? 'Refuser la demande' : 'Refuser le remplacement'}</button>
					</form>
				</details>
			{/if}
			{#if v.gestes.ouvrir}
				<form method="POST" action="?/ouvrir" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton principal">Ouvrir à tous<span class="masque">{` : ${v.texte}`}</span></button>
				</form>
			{/if}
			{#if v.gestes.desister}
				<form method="POST" action="?/desister" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton secondaire">Me désister<span class="masque">{` : ${v.texte}`}</span></button>
				</form>
			{/if}
			{#if v.gestes.refuserApresCoup}
				<details class="plus">
					<summary class="bouton secondaire">Refuser ce remplaçant<span class="masque">{` : ${v.texte}`}</span></summary>
					<form method="POST" action="?/refuserApresCoup" use:enhance>
						<input type="hidden" name="id" value={v.id} />
						<input type="hidden" name="confirmation" value="oui" />
						<p>{v.moi === 'demandeur' ? 'Vous restez d’astreinte' : `${qui} reste d’astreinte`} {v.texte}. {v.remplacant?.prenom ?? 'Le remplaçant'} est prévenu ; la demande ne repart pas.</p>
						<button type="submit" class="bouton danger">Oui, refuser ce remplaçant</button>
					</form>
				</details>
			{/if}
			{#if v.gestes.revenir}
				<form method="POST" action="?/revenir" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton principal">Je reviens finalement<span class="masque">{` : ${v.texte}`}</span></button>
				</form>
			{/if}
			{#if v.gestes.partir}
				<a class="bouton secondaire" href="/remplacements/{v.id}/partir">Partir sans remplaçant<span class="masque">{` : ${v.texte}`}</span></a>
			{/if}
			{#if v.gestes.annuler}
				<form method="POST" action="?/annuler" use:enhance>
					<input type="hidden" name="id" value={v.id} />
					<button type="submit" class="bouton secondaire">Annuler la demande<span class="masque">{` : ${v.texte}`}</span></button>
				</form>
			{/if}
		</div>
	{/if}
	{#if partie && v.gestes.prendrePartie}
		<div class="choix-partie" id="partie" hidden={!ouverte}>{@render partie()}</div>
	{/if}
</article>

<style>
	.carte {
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		gap: var(--espace-6);
		padding: var(--espace-16) var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
		overflow-wrap: anywhere;
	}
	/* Dans la carte d'une liste : une ligne, séparée des autres par un trait fin. */
	.ligne {
		border: 0;
		box-shadow: none;
		border-radius: 0;
		background: none;
	}
	@media (hover: hover) and (pointer: fine) {
		.ligne:has(.etire:hover) {
			background: color-mix(in srgb, var(--encre) 4%, var(--surface));
		}
	}
	a.etire {
		color: inherit;
		text-decoration: none;
	}
	@media (hover: hover) and (pointer: fine) {
		a.etire:hover {
			text-decoration: underline;
		}
	}
	/* Le lien du titre couvre toute la demande ; son repère du clavier aussi. */
	.etire::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.etire:focus-visible {
		outline: none;
	}
	.etire:focus-visible::after {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
		border-radius: inherit;
	}
	/* Les gestes restent touchables, au-dessus du lien ; entre eux, le clic va à la demande. */
	.gestes {
		position: relative;
		z-index: 1;
		pointer-events: none;
	}
	.gestes > * {
		pointer-events: auto;
	}
	.haut {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--espace-8);
	}
	.titre {
		margin: 0;
		font: 700 var(--texte-18) var(--police-titre);
	}
	p {
		margin: 0;
	}
	.quoi {
		font-weight: 600;
	}
	.doux,
	.mot {
		color: var(--doux);
	}
	.motif {
		color: var(--statut-danger-texte);
		font-weight: 600;
	}
	.suite,
	.avertissement {
		padding: var(--espace-8) var(--espace-12);
		border-radius: var(--rayon-bouton);
		background: var(--statut-alerte-fond);
		color: var(--statut-alerte-texte);
		border: 1px solid var(--statut-alerte-trait);
	}
	.gestes {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--espace-8);
		margin-top: var(--espace-6);
	}
	.bouton {
		min-height: var(--cible);
		display: inline-flex;
		align-items: center;
		padding: 0 var(--espace-16);
		border-radius: var(--rayon-bouton);
		font: inherit;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}
	.principal {
		border: 1px solid transparent;
		background: var(--rouge);
		color: var(--sur-rouge);
	}
	.secondaire {
		border: 1px solid var(--trait);
		background: var(--surface);
		color: var(--encre);
	}
	/* Un geste grave : contour et texte d'alerte, comme `Bouton variante="grave"`. */
	.danger {
		border: 1px solid var(--accent);
		background: var(--surface);
		color: var(--accent);
	}
	.plus {
		flex-basis: 100%;
	}
	/* Le choix d'une partie, juste sous les gestes, séparé d'eux par le trait fin des lignes. */
	.choix-partie {
		margin-top: var(--espace-8);
		padding-top: var(--espace-16);
		border-top: 1px solid var(--trait-doux);
	}
	.choix-partie[hidden] {
		display: none;
	}
	.plus form {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
		margin-top: var(--espace-12);
	}
	.plus form button {
		align-self: flex-start;
	}
	label {
		font-weight: 600;
	}
	textarea {
		padding: var(--espace-12) var(--espace-16);
		background: var(--surface);
		color: var(--encre);
		font: 400 var(--texte-16) var(--police);
		resize: vertical;
	}
</style>
