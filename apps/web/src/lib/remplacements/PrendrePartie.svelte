<script lang="ts">
	import { texteTranche, type Periode } from '@gyro-caserne/socle';
	import { enhance } from '$app/forms';
	import Bouton from '../ui/Bouton.svelte';
	import Champ from '../ui/Champ.svelte';
	import ChoixRadio from '../ui/ChoixRadio.svelte';
	import Plage from '../ui/Plage.svelte';
	import { dePartie, heureCourte, majuscule } from './textes.ts';

	// Prendre une partie d'une demande : les heures où l'agent est libre dans le reste, une plage à choisir dessus
	// (poignées, raccourcis, ou les deux heures à la minute), et le bouton qui dit ce qu'il prend.
	// `toutLeReste` : ses heures libres sont tout le reste à pourvoir.
	let { id, libres, toutLeReste = false }: { id: number; libres: Periode[]; toutLeReste?: boolean } = $props();

	let choix = $state('0');
	const morceau = $derived(libres[Number(choix)] ?? libres[0]!);
	// Au départ, tout le morceau ; un autre morceau choisi repart de lui.
	let debut = $state(libres[0]!.debut);
	let fin = $state(libres[0]!.fin);
	function choisir(p: Periode) {
		debut = p.debut;
		fin = p.fin;
	}
	$effect(() => choisir(morceau));

	const ms = (m: string) => Date.parse(`${m}:00Z`);
	// Le milieu du morceau, à l'heure : pour « Jusqu'à … » et « À partir de … » (à partir de deux heures).
	const milieu = $derived.by(() => {
		const duree = ms(morceau.fin) - ms(morceau.debut);
		if (duree < 2 * 3_600_000) return null;
		const m = Math.round((ms(morceau.debut) + duree / 2) / 3_600_000) * 3_600_000;
		return new Date(m).toISOString().slice(0, 16);
	});
	const valide = $derived(debut >= morceau.debut && fin <= morceau.fin && debut < fin);
	const options = $derived(libres.map((p, i) => ({ valeur: String(i), libelle: majuscule(texteTranche(p)), sous: dePartie(p) })));
</script>

<form method="POST" action="?/prendrePartie" class="partie" use:enhance>
	<input type="hidden" name="id" value={id} />
	{#if libres.length > 1}
		<ChoixRadio id="morceau-{id}" legende="Quelles heures ?" name="morceau" {options} bind:valeur={choix} disposition="rangees" />
	{/if}
	<Plage min={morceau.debut} max={morceau.fin} bind:debut bind:fin texte={heureCourte} libelle="Partie à prendre, {dePartie(morceau)}" />
	<div class="raccourcis" role="group" aria-label="Raccourcis">
		<Bouton variante="secondaire" onclick={() => choisir(morceau)}>{toutLeReste && libres.length === 1 ? 'Tout le reste' : 'Toutes ces heures'}</Bouton>
		{#if milieu}
			<Bouton variante="secondaire" onclick={() => choisir({ debut: morceau.debut, fin: milieu })}>Jusqu’à {heureCourte(milieu)}</Bouton>
			<Bouton variante="secondaire" onclick={() => choisir({ debut: milieu, fin: morceau.fin })}>À partir de {heureCourte(milieu)}</Bouton>
		{/if}
	</div>
	<div class="heures">
		<Champ id="debut-{id}" name="debut" type="datetime-local" libelle="Début" bind:valeur={debut} min={morceau.debut} max={morceau.fin} requis />
		<Champ id="fin-{id}" name="fin" type="datetime-local" libelle="Fin" bind:valeur={fin} min={morceau.debut} max={morceau.fin} requis />
	</div>
	<Bouton type="submit" desactive={!valide}>Prendre {valide ? dePartie({ debut, fin }) : 'ces heures'}</Bouton>
</form>

<style>
	.partie {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
	}
	.raccourcis {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-8);
	}
	.heures {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--espace-12);
	}
</style>
