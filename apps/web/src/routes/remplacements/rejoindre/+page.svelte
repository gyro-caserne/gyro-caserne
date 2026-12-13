<script lang="ts">
	import { untrack } from 'svelte';
	import { dePlage, texteDesPlaces, texteDurees, texteTranche, type GardeARejoindre } from '@gyro-caserne/socle';
	import { heure } from '#lib/murs/quand.ts';
	import { jourLong } from '#lib/planning/dates.ts';
	import Bouton from '#lib/ui/Bouton.svelte';
	import Champ from '#lib/ui/Champ.svelte';
	import Choix from '#lib/ui/Choix.svelte';
	import ChoixRadio from '#lib/ui/ChoixRadio.svelte';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import ListeRangees from '#lib/ui/ListeRangees.svelte';
	import Rangee from '#lib/ui/Rangee.svelte';
	import Vide from '#lib/ui/Vide.svelte';

	// Rejoindre une garde, pour le renfort polyvalent (décision 0059) : d'abord la garde, puis la durée. Écran d'urgence : ni humour ni animation.
	let { data, form } = $props();
	const majuscule = (t: string) => `${t[0]!.toUpperCase()}${t.slice(1)}`;
	const etat = (g: GardeARejoindre) => (g.arme ? 'Armée' : `Il manque ${texteDesPlaces(g.manque)}`);
	const miens = (g: GardeARejoindre) => (g.miens.length === 0 ? [] : [`Vous y venez en renfort, ${g.miens.map(dePlage).join(' et ')}`]);
	const sous = (g: GardeARejoindre) => [`${g.equipe}, ${dePlage(g)}`, etat(g), ...miens(g)];

	// Quelques heures : un début au quart d'heure (le jour dit s'il change), une durée du centre.
	const jour = $derived(data.choisie?.debut.slice(0, 10) ?? '');
	const options = $derived(data.debuts.map((d) => ({ valeur: d, libelle: d.slice(0, 10) === jour ? heure(d) : `${heure(d)}, ${jourLong(d)}` })));
	let debut = $state(untrack(() => data.debuts[0] ?? ''));
	let heures = $state(untrack(() => String(data.durees[0] ?? 2)));
	const durees = $derived(data.durees.map((h) => ({ valeur: String(h), libelle: `${h} h` })));
	const commencee = $derived(data.choisie !== null && data.choisie.debut <= data.maintenant);
	const message = $derived(form?.message ?? '');
	// Un refus garde la garde choisie à l'écran.
	const agir = $derived(`?garde=${data.choisie?.debut ?? ''}&/rejoindre`);
</script>

<svelte:head>
	<title>Rejoindre une garde</title>
</svelte:head>

<div class="page rejoindre-page">
	<EnTetePage titre="Rejoindre une garde" phrase="Sans accord. Le chef de garde de l’équipe est prévenu, vous comptez aussitôt dans les présents." retour={{ href: '/remplacements', libelle: 'Remplacements' }} />
	<p class="erreur" class:masque={!message} role="alert">{message}</p>

	{#if data.choisie}
		{@const g = data.choisie}
		<p class="resume rejoindre-garde">
			<span><strong>{majuscule(texteTranche(g))}</strong>, {g.equipe}, {dePlage(g)}. {etat(g)}.</span>
			<a href="/remplacements/rejoindre">Changer<span class="masque">{' de garde'}</span></a>
		</p>

		{#if !commencee}
			<section class="carte rejoindre-duree" aria-labelledby="titre-toute">
				<h2 id="titre-toute">Toute la garde</h2>
				<form method="POST" action={agir}>
					<input type="hidden" name="debut" value={g.debut} />
					<input type="hidden" name="fin" value={g.fin} />
					<Bouton type="submit">Rejoindre toute la garde</Bouton>
				</form>
			</section>
		{/if}

		{#if data.debuts.length > 0}
			<section class="carte rejoindre-duree" aria-labelledby="titre-heures">
				<h2 id="titre-heures">Quelques heures</h2>
				<form method="POST" action={agir} class="formulaire">
					<Choix id="debut-heures" libelle="Début" name="debut" {options} bind:valeur={debut} requis />
					<ChoixRadio id="heures" legende="Durée" name="heures" options={durees} bind:valeur={heures} />
					<p class="doux">{texteDurees(data.durees)}, dans la garde.</p>
					<div><Bouton type="submit" variante="secondaire">Rejoindre ces heures</Bouton></div>
				</form>
			</section>
		{/if}

		<section class="carte rejoindre-duree" aria-labelledby="titre-creneau">
			<h2 id="titre-creneau">Un créneau</h2>
			<form method="POST" action={agir} class="formulaire">
				<Champ id="debut-creneau" name="debut" type="datetime-local" libelle="Début" requis aide="À la minute, à venir, dans la garde." />
				<Champ id="fin-creneau" name="fin" type="datetime-local" libelle="Fin" requis aide="Au moins 1 h après le début, au plus tard à la fin de la garde." />
				<div><Bouton type="submit" variante="secondaire">Rejoindre ce créneau</Bouton></div>
			</form>
		</section>
	{:else if data.gardes.length === 0}
		<Vide titre="Aucune garde dans les 7 prochains jours." texte="Les gardes apparaissent ici une fois le planning publié et l’armement des gardes en service." gyro={false} />
	{:else}
		<ListeRangees titre="Les gardes des 7 prochains jours">
			{#each data.gardes as g (g.debut)}
				<li>
					<Rangee titre={majuscule(texteTranche(g))} sous={sous(g)} href="/remplacements/rejoindre?garde={g.debut}" alerte={!g.arme} />
				</li>
			{/each}
		</ListeRangees>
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
	p,
	h2 {
		margin: 0;
	}
	h2 {
		font: 700 var(--texte-20) var(--police-titre);
	}
	.carte {
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.formulaire {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
	}
	.resume {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--espace-4) var(--espace-12);
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		background: var(--statut-neutre-fond);
	}
	.resume a {
		color: var(--encre);
		font-weight: 600;
	}
	.doux {
		color: var(--doux);
	}
	.erreur {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		font-weight: 600;
		background: var(--statut-danger-fond);
		color: var(--statut-danger-texte);
		border: 1px solid var(--statut-danger-trait);
	}
</style>
