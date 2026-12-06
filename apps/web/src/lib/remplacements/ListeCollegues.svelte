<script lang="ts">
	import { onMount } from 'svelte';
	import { plat } from '../messagerie/recherche.ts';
	import { pluriel } from '../pluriel.ts';
	import Bouton from '../ui/Bouton.svelte';
	import Visage from '../ui/Visage.svelte';
	import { DESSINS } from '../ui/icones-roles.ts';

	type Collegue = { id: number; prenom: string; nom: string; equipe: { nom: string; couleur: string } | null; aptitudes: string[]; manque: string[] };

	// Les collègues libres, en boutons radio (un seul) ou en cases à cocher (`multiple`, autant que voulu), avec une recherche
	// (envoyée au serveur sans JavaScript, filtrée en direct avec).
	// `tous` : le nombre de disponibles prévenus si l'agent choisit « Tout le monde » (remplacement seulement).
	let {
		collegues,
		name,
		choisi,
		choisis = [],
		multiple = false,
		recherche,
		etape,
		tous = null,
		legende,
		sur = 'ces périodes',
		court = false,
		selection = $bindable([])
	}: {
		collegues: Collegue[];
		name: string;
		choisi: number | 'tous' | null;
		// Les collègues déjà cochés (`multiple`).
		choisis?: number[];
		multiple?: boolean;
		recherche: string;
		etape: string;
		tous?: number | null;
		legende: string;
		// Ce que les collègues prendraient : « ces périodes », « ce créneau ».
		sur?: string;
		// Quelques heures : conclu dès l'acceptation, le chef de garde peut refuser jusqu'au début.
		court?: boolean;
		// Les collègues cochés, suivis par l'écran (son récapitulatif).
		selection?: number[];
	} = $props();
	// Au-delà, autant prévenir tout le monde (le socle refuse plus).
	const MAX = 50;

	// svelte-ignore state_referenced_locally
	let filtre = $state(recherche);
	// Le choix en cours reste affiché même si la recherche ne le trouve plus. Avec des cases, `coche` est « tous » ou vide,
	// et `ids` les collègues cochés ; « Tout le monde » est coché d'office tant qu'aucun collègue ne l'est.
	// svelte-ignore state_referenced_locally
	let ids = $state<number[]>(multiple ? (choisi !== null && choisi !== 'tous' ? [choisi, ...choisis] : choisis) : []);
	// svelte-ignore state_referenced_locally
	let coche = $state<string>(choisi === null || (multiple && choisi !== 'tous') ? (tous !== null && ids.length === 0 ? 'tous' : '') : String(choisi));
	const estCoche = (c: Collegue) => (multiple ? ids.includes(c.id) : String(c.id) === coche);
	const visibles = $derived(collegues.filter((c) => !plat(filtre) || plat(`${c.prenom} ${c.nom}`).includes(plat(filtre)) || estCoche(c)));
	// Ceux à qui rien ne manque : le raccourci les coche d'un geste.
	const aptes = $derived(collegues.filter((c) => c.manque.length === 0).map((c) => c.id));
	const sous = (c: Collegue) => {
		const aptitudes = c.aptitudes.length ? c.aptitudes.join(', ') : 'pas d’aptitude inscrite';
		return c.equipe ? `${c.equipe.nom} (${aptitudes})` : aptitudes.charAt(0).toUpperCase() + aptitudes.slice(1);
	};
	function basculer(c: Collegue, oui: boolean) {
		if (!multiple) {
			coche = String(c.id);
			return;
		}
		ids = oui ? [...ids.filter((x) => x !== c.id), c.id].slice(0, MAX) : ids.filter((x) => x !== c.id);
		if (oui) coche = '';
	}
	function cocherAptes() {
		ids = [...ids, ...aptes.filter((x) => !ids.includes(x))].slice(0, MAX);
		if (ids.length > 0) coche = '';
	}
	$effect(() => {
		selection = ids;
	});
	// Sans JavaScript, le raccourci recharge l'étape avec les cases cochées ; avec, il coche sur place.
	let monte = $state(false);
	onMount(() => (monte = true));
	const annonce = $derived(ids.length >= MAX ? `${MAX} collègues cochés, le plus possible. Pour en prévenir davantage, choisissez « Tout le monde ».` : ids.length > 0 ? `${pluriel(ids.length, 'collègue coché', 'collègues cochés')}.` : coche === 'tous' ? 'Tout le monde sera prévenu.' : 'Aucun collègue coché.');
</script>

<fieldset class="choix">
	<legend>{legende}</legend>
	{#if tous !== null}
		<label class="rangee">
			<input type="radio" {name} value="tous" checked={coche === 'tous'} onchange={() => ((coche = 'tous'), (ids = []))} />
			<span class="corps">
				<span class="titre">Tout le monde</span>
				<span class="sous">{tous > 0 ? `${pluriel(tous, 'collègue disponible prévenu', 'collègues disponibles prévenus')} en même temps. Le premier qui accepte vous remplace.` : `Aucun collègue n’est libre sur ${sur} pour l’instant.`}</span>
			</span>
		</label>
		<p class="ou">{multiple ? 'Ou des collègues précis' : 'Ou un collègue précis'}</p>
	{/if}
	<p class="aide" id="{name}-aide">Seuls les collègues libres sur {sur} sont proposés.{multiple ? ' Cochez-en autant que vous voulez. Le premier qui accepte vous remplace.' : ''}</p>
	{#if collegues.length > 0}
		<div class="recherche">
			<label for="{name}-q" class="masque">Chercher un collègue</label>
			<input id="{name}-q" type="search" name="q" bind:value={filtre} placeholder="Chercher un collègue" aria-describedby="{name}-aide" autocomplete="off" />
			<button type="submit" name="etape" value={etape} class="loupe"
				><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d={DESSINS.loupe} /></svg><span class="masque">Chercher</span></button
			>
		</div>
	{/if}
	<!-- Après la recherche : sans JavaScript, Entrée dans la recherche envoie la loupe, premier bouton du formulaire. -->
	{#if multiple && aptes.length > 0}
		<div class="raccourci-aptes">
			<Bouton type={monte ? 'button' : 'submit'} variante="secondaire" name="cocher" value="aptes" onclick={monte ? cocherAptes : undefined}>Cocher ceux qui ont mes aptitudes</Bouton>
		</div>
	{/if}
	{#if multiple && tous !== null && !monte}<p class="aide">Pour prévenir tout le monde, décochez les collègues. Une case cochée l’emporte.</p>{/if}
	{#if multiple}<p class="aide nombre-coches" aria-live="polite">{annonce}</p>{/if}
	<ul role="list">
		{#each visibles as c (c.id)}
			<li>
				<label class="rangee">
					{#if multiple}
						<input type="checkbox" {name} value={c.id} checked={ids.includes(c.id)} onchange={(e) => basculer(c, e.currentTarget.checked)} />
					{:else}
						<input type="radio" {name} value={c.id} checked={coche === String(c.id) || (tous === null && visibles.length === 1)} onchange={() => basculer(c, true)} />
					{/if}
					<Visage prenom={c.prenom} nom={c.nom} couleur={c.equipe?.couleur ?? null} taille={40} />
					<span class="corps">
						<span class="titre">{c.prenom} {c.nom}</span>
						<span class="sous">{sous(c)}</span>
						{#if c.manque.length > 0}<span class="manque"><strong>Il lui manque {c.manque.join(', ')}.</strong> {court ? 'Votre chef de garde sera prévenu et pourra refuser jusqu’au début.' : 'Votre chef de garde devra valider.'}</span>{/if}
					</span>
				</label>
			</li>
		{:else}
			<li class="vide">{collegues.length === 0 ? `Personne n’est libre sur ${sur} pour l’instant.` : 'Aucun collègue libre à ce nom.'}</li>
		{/each}
	</ul>
</fieldset>

<style>
	.choix {
		margin: 0;
		padding: 0;
		border: 0;
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
		min-width: 0;
	}
	legend {
		float: left;
		padding: 0;
		font: 700 var(--texte-18) var(--police-titre);
	}
	p {
		margin: 0;
		clear: both;
	}
	.raccourci-aptes {
		clear: both;
	}
	.ou {
		margin-top: var(--espace-8);
		font-weight: 700;
	}
	.aide,
	.sous,
	.vide {
		color: var(--doux);
		font-size: var(--texte-15);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--espace-6);
	}
	.rangee {
		clear: both;
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: var(--espace-12);
		padding: var(--espace-8) var(--espace-16);
		border: 1px solid var(--trait);
		border-radius: var(--rayon-grand);
		background: var(--surface);
		cursor: pointer;
	}
	.rangee:has(input:checked) {
		border: 2px solid var(--encre);
		padding: calc(var(--espace-12) - 1px) calc(var(--espace-16) - 1px);
	}
	.rangee:has(input:focus-visible) {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.rangee > input {
		flex: none;
		width: 22px;
		height: 22px;
		margin: 0;
	}
	.corps {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.titre {
		font-weight: 700;
	}
	.manque {
		margin-top: var(--espace-4);
		padding: var(--espace-4) var(--espace-12);
		border-radius: var(--rayon-bouton);
		background: var(--statut-alerte-fond);
		color: var(--statut-alerte-texte);
		border: 1px solid var(--statut-alerte-trait);
		font-size: var(--texte-15);
	}
	.recherche {
		display: flex;
		gap: var(--espace-6);
	}
	.recherche input {
		flex: 1;
		min-width: 0;
		min-height: var(--cible);
		padding: 0 var(--espace-16);
		background: var(--surface);
		color: var(--encre);
		font: 400 var(--texte-16) var(--police);
	}
	.loupe {
		flex: none;
		width: var(--cible);
		height: var(--cible);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--trait);
		border-radius: var(--rayon-bouton);
		background: var(--surface);
		color: var(--encre);
		cursor: pointer;
	}
	@media (min-width: 900px) {
		ul {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
