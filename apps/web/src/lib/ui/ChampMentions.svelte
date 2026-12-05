<script module lang="ts">
	import type { Mentionnable } from '#lib/murs/mentions.ts';

	type Liste = { personnes: Mentionnable[]; tous: boolean } | null;
	// Les personnes de chaque mur, lues une fois par page (oubliées à chaque navigation), à la première frappe de @.
	// Un échec n'est pas gardé : la frappe suivante relit.
	const lues = new Map<string, Promise<Liste>>();
	function personnesDe(mur: string): Promise<Liste> {
		const deja = lues.get(mur);
		if (deja) return deja;
		const liste: Promise<Liste> = fetch(`/echanges/${mur}/personnes`)
			.then((r) => (r.ok ? (r.json() as Promise<Liste>) : null))
			.catch(() => null);
		lues.set(mur, liste);
		void liste.then((l) => {
			if (l === null && lues.get(mur) === liste) lues.delete(mur);
		});
		return liste;
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { inserer, mentionsGardees, rechercheEnCours, suggestions, type Choisie, type Suggestion } from '#lib/murs/mentions.ts';
	import { pluriel } from '#lib/pluriel.ts';

	// Une zone de texte où @ propose les personnes qui voient le mur (et @tous pour qui y a droit) : flèches, Entrée ou Tab pour
	// choisir, Échap pour fermer, ou un appui sur le nom. Le texte montre « @Julie Martin » ; les mentions choisies partent dans
	// le champ « mentions ». Sans JavaScript, ou sans `mur` (une personne d'un profil extérieur), une zone de texte simple.
	let {
		id,
		name = 'texte',
		mur,
		valeur = $bindable(''),
		choisies = $bindable([]),
		champ = $bindable(),
		lignes = 3,
		maxlength,
		requis = false,
		invalide = false,
		decrit
	}: { id: string; name?: string; mur: string | null; valeur?: string; choisies?: Choisie[]; champ?: HTMLTextAreaElement; lignes?: number; maxlength?: number; requis?: boolean; invalide?: boolean; decrit?: string } = $props();

	let liste = $state<Liste>(null);
	onNavigate(() => lues.clear());
	let listeDe = '';
	// La recherche en cours : de `debut` (le @) à `fin` (le curseur), gardée si le doigt quitte un instant la zone de texte.
	let recherche = $state<{ debut: number; fin: number; mots: string } | null>(null);
	let dedans = $state(false);
	let active = $state(0);
	let fermee = $state(false);
	const proposees = $derived<Suggestion[]>(recherche && liste && !fermee ? suggestions(liste.personnes, liste.tous, recherche.mots) : []);
	const ouverte = $derived(dedans && proposees.length > 0);
	const gardees = $derived(mentionsGardees(valeur, choisies));
	const annonce = $derived(ouverte ? `${pluriel(proposees.length, 'suggestion')}. Flèches pour choisir, Entrée pour mentionner.` : '');

	async function lire() {
		if (!champ) return;
		const fin = champ.selectionStart;
		const lue = rechercheEnCours(valeur, fin);
		const trouvee = lue && { ...lue, fin };
		// Fermée par Échap, la liste se rouvre à la lettre suivante ou à un nouveau @.
		if (trouvee?.debut !== recherche?.debut || trouvee?.mots !== recherche?.mots) fermee = false;
		recherche = trouvee;
		active = 0;
		if (!trouvee || !mur) return;
		if (listeDe !== mur || liste === null) {
			listeDe = mur;
			liste = null;
			const lue = await personnesDe(mur);
			if (listeDe === mur) liste = lue;
		}
	}

	async function choisir(s: Suggestion) {
		if (!champ || !recherche) return;
		const fait = inserer(valeur, recherche.debut, recherche.fin, s.nom);
		valeur = fait.texte;
		if (!choisies.some((c) => c.id === s.id)) choisies = [...choisies, { id: s.id, nom: s.nom }];
		recherche = null;
		await tick();
		champ.focus();
		champ.setSelectionRange(fait.curseur, fait.curseur);
	}

	function clavier(e: KeyboardEvent) {
		if (!ouverte) return;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			active = (active + (e.key === 'ArrowDown' ? 1 : proposees.length - 1)) % proposees.length;
		} else if (e.key === 'Enter' || e.key === 'Tab') {
			e.preventDefault();
			void choisir(proposees[active]!);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			fermee = true;
		}
	}
</script>

<textarea
	{id}
	{name}
	rows={lignes}
	{maxlength}
	required={requis}
	aria-invalid={invalide ? 'true' : undefined}
	aria-describedby={[decrit, mur && `${id}-mentions-aide`].filter(Boolean).join(' ') || undefined}
	aria-autocomplete={mur ? 'list' : undefined}
	aria-controls={mur ? `${id}-suggestions` : undefined}
	aria-activedescendant={ouverte ? `${id}-suggestion-${active}` : undefined}
	bind:value={valeur}
	bind:this={champ}
	oninput={lire}
	onclick={lire}
	onkeydown={clavier}
	onfocus={() => (dedans = true)}
	onblur={() => setTimeout(() => (dedans = document.activeElement === champ), 200)}
></textarea>
<input type="hidden" name="mentions" value={JSON.stringify(gardees)} />
{#if mur}
	<span id="{id}-mentions-aide" class="masque">Tapez @ pour mentionner un collègue.</span>
	<ul id="{id}-suggestions" class="mentions-suggestions" role="listbox" aria-label="Personnes à mentionner" hidden={!ouverte}>
		{#each proposees as s, i (s.id)}
			<!-- Le choix se fait au clavier depuis la zone de texte ; à la souris ou au doigt, sans lui ôter le focus. -->
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li id="{id}-suggestion-{i}" role="option" aria-selected={i === active} class:mentions-active={i === active} onmousedown={(e) => e.preventDefault()} onclick={() => void choisir(s)}>
				<span class="mentions-nom">@{s.nom}</span>{#if s.sous}<span class="mentions-sous">{s.sous}</span>{/if}
			</li>
		{/each}
	</ul>
	<p class="masque mentions-annonce" role="status">{annonce}</p>
{/if}

<style>
	textarea {
		box-sizing: border-box;
		width: 100%;
		padding: var(--espace-12);
	}
	textarea[aria-invalid='true'] {
		border: 2px solid var(--accent);
	}
	.mentions-suggestions {
		margin: 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--trait);
		border-radius: var(--rayon-grand);
		background: var(--menu-fond);
		overflow: hidden;
	}
	.mentions-suggestions[hidden] {
		display: none;
	}
	.mentions-suggestions li {
		min-height: var(--cible);
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0 var(--espace-8);
		padding: var(--espace-6) var(--espace-16);
		cursor: pointer;
	}
	.mentions-suggestions li + li {
		border-top: 1px solid var(--trait-doux);
	}
	/* La suggestion active : un fond et un contour, pas la couleur seule. */
	.mentions-suggestions .mentions-active {
		background: var(--menu-actif);
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.mentions-nom {
		font-weight: 600;
	}
	.mentions-sous {
		color: var(--doux);
		font-size: var(--texte-14);
	}
	@media (hover: hover) and (pointer: fine) {
		.mentions-suggestions li:hover {
			background: var(--menu-actif);
		}
	}
</style>
