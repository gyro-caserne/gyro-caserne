<script lang="ts">
	import { compteur } from './compteur.ts';

	// Sous une zone de texte limitée, reliée par `aria-describedby` à `id`.
	let { id, valeur, max }: { id: string; valeur: string; max: number } = $props();
	const etat = $derived(compteur(valeur.length, max));
</script>

<p {id} class="compteur" class:atteinte={valeur.length >= max}>{#if etat.texte}{etat.texte}<span class="masque">{' caractères'}</span>{/if}</p>
<p class="masque" aria-live="polite">{etat.annonce}</p>

<style>
	.compteur {
		margin: 0;
		align-self: flex-end;
		color: var(--doux);
		font-size: var(--texte-14);
		font-variant-numeric: tabular-nums;
	}
	.compteur:empty {
		display: none;
	}
	.atteinte {
		color: var(--statut-alerte-texte);
		font-weight: 600;
	}
</style>
