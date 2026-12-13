<script lang="ts">
	import { untrack } from 'svelte';
	import { RAISONS_DEPART } from '@gyro-caserne/socle';
	import Champ from '../ui/Champ.svelte';
	import ChoixRadio from '../ui/ChoixRadio.svelte';

	// Le motif d'un départ, toujours demandé, et sa précision facultative. Vus du seul agent et des chefs.
	let { raison = '', precision = '' }: { raison?: string; precision?: string } = $props();
	let choisie = $state(untrack(() => raison));
	const options = RAISONS_DEPART.map((r) => ({ valeur: r, libelle: r }));
</script>

<ChoixRadio id="raison" legende="Motif" name="raison" {options} bind:valeur={choisie} disposition="tuiles" requis />
<Champ id="precision" name="precision" libelle="Précision (facultative)" maxlength={200} lignes={2} valeur={precision} />
<p class="motif-prive">Le motif n’est vu que par vous et les chefs.</p>

<style>
	.motif-prive {
		margin: 0;
		color: var(--doux);
	}
</style>
