<script lang="ts">
	import { morceaux } from '@gyro-caserne/socle/mentions';

	// Le texte d'une publication ou d'un commentaire, ses mentions mises en valeur (« @Julie Martin »). Tout reste du texte :
	// rien de ce qu'un agent écrit n'est lu comme du HTML.
	let { texte }: { texte: string } = $props();
</script>

{#each morceaux(texte) as m, i (i)}{#if 'mention' in m}<span class="texte-mention">@{m.mention}</span>{:else}{m.texte}{/if}{/each}

<style>
	.texte-mention {
		font-weight: 700;
		color: var(--encre);
	}
</style>
