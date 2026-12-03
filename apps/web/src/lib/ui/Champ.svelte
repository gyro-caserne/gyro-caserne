<script lang="ts">
	import Compteur from './Compteur.svelte';

	let {
		id,
		libelle,
		type = 'text',
		name,
		valeur = $bindable(''),
		erreur,
		aide,
		autocomplete,
		inputmode,
		requis = false,
		maxlength,
		lignes,
		min,
		max
	}: {
		id: string;
		libelle: string;
		type?: string;
		name: string;
		valeur?: string;
		erreur?: string;
		aide?: string;
		autocomplete?: AutoFill;
		// Clavier proposé au téléphone (« numeric » pour un code).
		inputmode?: 'numeric' | 'email' | 'tel' | 'text';
		requis?: boolean;
		maxlength?: number;
		// Plusieurs lignes : une zone de texte de cette hauteur.
		lignes?: number;
		// Une date ou une heure : les bornes proposées par le sélecteur.
		min?: string;
		max?: string;
	} = $props();

	const idAide = $derived(`${id}-aide`);
	const idErreur = $derived(`${id}-erreur`);
	// Une zone de texte limitée a son compteur.
	const idCompteur = $derived(lignes && maxlength ? `${id}-compteur` : undefined);
	const decrit = $derived([aide && idAide, idCompteur, erreur && idErreur].filter(Boolean).join(' ') || undefined);
</script>

<div class="champ">
	<label for={id}>{libelle}</label>
	{#if aide}<p id={idAide} class="aide">{aide}</p>{/if}
	{#if lignes}
		<textarea {id} {name} required={requis} {maxlength} rows={lignes} bind:value={valeur} aria-invalid={erreur ? 'true' : undefined} aria-describedby={decrit}></textarea>
		{#if idCompteur && maxlength}<Compteur id={idCompteur} valeur={valeur ?? ''} max={maxlength} />{/if}
	{:else}
	<input
		{id}
		{name}
		{type}
		{autocomplete}
		{inputmode}
		required={requis}
		{maxlength}
		{min}
		{max}
		bind:value={valeur}
		aria-invalid={erreur ? 'true' : undefined}
		aria-describedby={decrit}
	/>
	{/if}
	{#if erreur}<p id={idErreur} class="erreur">{erreur}</p>{/if}
</div>

<style>
	.champ {
		display: flex;
		flex-direction: column;
		gap: var(--espace-6);
	}
	label {
		font-weight: 600;
	}
	input,
	textarea {
		min-height: var(--cible);
		padding: 0 var(--espace-16);
		background: var(--surface);
		color: var(--encre);
		font: 400 var(--texte-16) var(--police);
	}
	textarea {
		padding: var(--espace-12) var(--espace-16);
		resize: vertical;
		line-height: 1.4;
	}
	:is(input, textarea)[aria-invalid='true'] {
		border-color: var(--accent);
	}
	p {
		margin: 0;
		font-size: var(--texte-15);
	}
	.aide {
		color: var(--doux);
	}
	.erreur {
		color: var(--accent);
		font-weight: 600;
	}
</style>
