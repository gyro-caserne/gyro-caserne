<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import type { Casquette } from '@gyro-caserne/socle';
	import { montrerCouranteDeCote } from './zone-defilante.ts';

	// Une casquette par rôle tenu ; chacune est un lien (?casquette=…), la page se charge côté serveur.
	let { casquettes, choisie }: { casquettes: Casquette[]; choisie: string } = $props();
	// Au-delà de trois, une ligne qui défile jusqu'au bord de l'écran plutôt que des libellés écrasés.
	const defile = $derived(casquettes.length > 3);
	// La casquette choisie est ramenée à l'écran.
	let ligne = $state<HTMLElement>();
	afterNavigate(() => montrerCouranteDeCote(ligne));
</script>

<nav aria-label="Casquettes">
	<ul role="list" class={defile ? 'filtres-defilants casquettes-defilantes' : 'segments'} bind:this={ligne}>
		{#each casquettes as c (c.id)}
			<li>
				<a
					class={defile ? 'filtre' : undefined}
					href="?casquette={encodeURIComponent(c.id)}"
					aria-current={c.id === choisie ? 'true' : undefined}
					aria-label={c.compte > 0 ? `${c.nom}, ${c.compte} en attente` : undefined}
					data-sveltekit-reset="false"
					data-sveltekit-replacestate
				>
					<span>{c.nom}</span>
					{#if c.compte > 0}<span class="compte" aria-hidden="true">{c.compte}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.casquettes-defilantes {
		list-style: none;
	}
	.casquettes-defilantes > li {
		display: flex;
	}
	.filtre {
		gap: var(--espace-8);
	}
	/* La choisie, comme un filtre choisi : fond plein et gras. */
	.casquettes-defilantes .filtre[aria-current='true'] {
		background: var(--encre);
		color: var(--surface);
		border-color: var(--encre);
		font-weight: 700;
	}
	.compte {
		min-width: 22px;
		height: 22px;
		padding: 0 var(--espace-6);
		border-radius: var(--rayon-bouton);
		background: var(--rouge);
		color: var(--sur-rouge);
		font-size: var(--texte-14);
		font-weight: 700;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
</style>
