<script lang="ts">
	import { untrack } from 'svelte';
	import { texteDurees } from '@gyro-caserne/socle';
	import { heure } from '#lib/murs/quand.ts';
	import { jourLong } from '#lib/planning/dates.ts';
	import ChoixMotif from '#lib/remplacements/ChoixMotif.svelte';
	import Bouton from '#lib/ui/Bouton.svelte';
	import Champ from '#lib/ui/Champ.svelte';
	import Choix from '#lib/ui/Choix.svelte';
	import ChoixRadio from '#lib/ui/ChoixRadio.svelte';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import ListeRangees from '#lib/ui/ListeRangees.svelte';
	import Rangee from '#lib/ui/Rangee.svelte';
	import { DESSINS } from '#lib/ui/icones-roles.ts';
	import Vide from '#lib/ui/Vide.svelte';

	let { data, form } = $props();
	const PHRASE = 'Un chef doit accepter. Jusque-là, vous restez prévu.';
	const titre = $derived(data.duree === 'creneau' ? 'Partir sur un créneau' : data.duree === 'court' ? 'Partir quelques heures' : 'Partir sans remplaçant');
	const message = $derived(form?.message ?? '');

	// Quelques heures : le début au quart d'heure, puis une durée du centre qui y tient (comme le remplacement court).
	const jour = $derived(data.debuts[0]?.debut.slice(0, 10) ?? '');
	const options = $derived(data.debuts.map((d) => ({ valeur: d.debut, libelle: d.debut.slice(0, 10) === jour ? heure(d.debut) : `${heure(d.debut)}, ${jourLong(d.debut)}` })));
	let debut = $state(untrack(() => data.debuts[0]?.debut ?? ''));
	const possibles = $derived(data.debuts.find((d) => d.debut === debut)?.durees ?? data.durees.slice(0, 1));
	let heures = $state(untrack(() => String(data.debuts[0]?.durees[0] ?? data.durees[0] ?? 2)));
	$effect(() => {
		if (!possibles.includes(Number(heures))) heures = String(possibles[0] ?? data.durees[0]);
	});
	const durees = $derived(possibles.map((h) => ({ valeur: String(h), libelle: `${h} h` })));
</script>

<svelte:head>
	<title>{titre}</title>
</svelte:head>

<div class="page partir-page">
	<EnTetePage {titre} phrase={PHRASE} retour={data.duree ? { href: '/remplacements/partir', libelle: 'Partir sans remplaçant' } : { href: '/remplacements/demander', libelle: 'Me faire remplacer' }} />

	{#if data.duree === null}
		<ListeRangees>
			{#if data.debuts.length > 0}<li><Rangee href="/remplacements/partir?duree=court" icone="calendrier" dessin={DESSINS.horloge} titre="Quelques heures aujourd’hui" sous="{texteDurees(data.durees)} de votre astreinte du jour" /></li>{/if}
			<li><Rangee href="/remplacements/demander?mode=partir" icone="calendrier" titre="Une ou plusieurs gardes" sous="Choisir la semaine, puis les jours" /></li>
			<li><Rangee href="/remplacements/partir?duree=creneau" icone="calendrier" dessin={DESSINS.creneau} titre="Un créneau" sous="Le début et la fin, dans une astreinte à venir" /></li>
		</ListeRangees>
		<p class="partir-doux">Pour un départ sans remplaçant, cherchez d’abord un collègue. Si personne n’est libre, un chef décide.</p>
	{:else if data.duree === 'court' && data.debuts.length === 0}
		<Vide titre="Aucune plage libre aujourd’hui." texte="Quelques heures se demandent le jour de votre astreinte, sur des heures pas encore demandées." action={{ href: '/remplacements/partir', libelle: 'Choisir une autre durée' }} gyro={false} />
	{:else}
		<p class="partir-erreur" class:masque={!message} role="alert">{message}</p>
		<form method="POST" class="partir-carte">
			<input type="hidden" name="duree" value={data.duree} />
			{#if data.duree === 'court'}
				<Choix id="debut" libelle="Début" name="debut" {options} bind:valeur={debut} requis />
				<ChoixRadio id="heures" legende="Durée" name="heures" options={durees} bind:valeur={heures} />
			{:else}
				<Champ id="debut" name="debut" type="datetime-local" libelle="Début" requis valeur={form && 'debut' in form ? String(form.debut) : ''} />
				<Champ id="fin" name="fin" type="datetime-local" libelle="Fin" requis valeur={form && 'fin' in form ? String(form.fin) : ''} />
				<p class="partir-doux">Au moins 1 h, dans vos astreintes à venir.</p>
			{/if}
			<ChoixMotif />
			<div class="partir-boutons"><Bouton type="submit">Envoyer au chef</Bouton></div>
		</form>
	{/if}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		max-width: var(--largeur-lecture);
		margin-inline: auto;
		width: 100%;
	}
	p {
		margin: 0;
	}
	.partir-carte {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.partir-boutons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-8);
	}
	.partir-doux {
		color: var(--doux);
	}
	.partir-erreur {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		font-weight: 600;
		background: var(--statut-danger-fond);
		color: var(--statut-danger-texte);
		border: 1px solid var(--statut-danger-trait);
	}
</style>
