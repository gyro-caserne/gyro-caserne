<script lang="ts">
	import ChoixMotif from '#lib/remplacements/ChoixMotif.svelte';
	import { momentLong } from '#lib/planning/dates.ts';
	import Bouton from '#lib/ui/Bouton.svelte';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import ListeRangees from '#lib/ui/ListeRangees.svelte';
	import Rangee from '#lib/ui/Rangee.svelte';
	import Vide from '#lib/ui/Vide.svelte';

	let { data, form } = $props();
	const titre = $derived(data.sens === 'quitter' ? 'Quitter la manœuvre' : data.sens === 'rejoindre' ? 'Rejoindre la manœuvre' : 'Quitter ou rejoindre une manœuvre');
	const retour = $derived(data.depuis === 'planning' ? { href: '/planning', libelle: 'Planning' } : data.choisie ? { href: '/remplacements/manoeuvre/chef', libelle: 'Manœuvres' } : { href: '/remplacements/demander', libelle: 'Me faire remplacer' });
	const sous = (m: { debut: string; demandee: boolean; tous: boolean }) => `${momentLong(m.debut)}${m.tous ? ', tout le centre' : ''}${m.demandee ? ', demande envoyée' : ''}`;
	const lien = (m: { id: number; demandeId: number | null }) => (m.demandeId !== null ? `/remplacements/${m.demandeId}` : `/remplacements/manoeuvre/chef?m=${m.id}`);
</script>

<svelte:head>
	<title>{titre}</title>
</svelte:head>

<div class="page chef-manoeuvre">
	<EnTetePage {titre} phrase="Un chef décide. Jusque-là, rien ne change." {retour} />
	<p class="chef-erreur" class:masque={!form?.message && !data.introuvable} role="alert">{form?.message ?? (data.introuvable ? 'Cette manœuvre est passée ou annulée. Choisissez-en une autre.' : '')}</p>

	{#if data.choisie && data.choisie.demandeId !== null}
		<section class="chef-carte" aria-label="Demande en cours">
			<p class="chef-quoi">« {data.choisie.theme} », {momentLong(data.choisie.debut)}</p>
			<p>Votre demande attend la réponse d’un chef.</p>
			<div><a class="lien-secondaire" href="/remplacements/{data.choisie.demandeId}">Voir la demande</a></div>
		</section>
	{:else if data.choisie && data.sens}
		<form method="POST" class="chef-carte">
			<input type="hidden" name="m" value={data.choisie.id} />
			<input type="hidden" name="sens" value={data.sens} />
			<p class="chef-quoi">« {data.choisie.theme} », {momentLong(data.choisie.debut)}</p>
			{#if data.sens === 'quitter'}
				<p>{data.choisie.tous ? 'Vous êtes convoqué avec tout le centre. Si un chef accepte, vous êtes noté absent.' : 'Vous êtes convoqué. Si un chef accepte, vous ne l’êtes plus.'}</p>
				<ChoixMotif />
			{:else}
				<p>Vous n’êtes pas convoqué. Si un chef accepte, vous l’êtes, et vous êtes noté présent.</p>
			{/if}
			<div><Bouton type="submit">Envoyer au chef</Bouton></div>
		</form>
	{:else}
		<section class="chef-groupe" aria-labelledby="chef-miennes">
			<h2 id="chef-miennes">Mes manœuvres</h2>
			{#if data.miennes.length > 0}
				<ListeRangees>
					{#each data.miennes as m (m.id)}<li><Rangee href={lien(m)} icone="casque" titre={m.theme} sous={sous(m)} /></li>{/each}
				</ListeRangees>
			{:else}
				<p class="chef-doux">Aucune manœuvre à venir où vous êtes convoqué.</p>
			{/if}
		</section>
		<section class="chef-groupe" aria-labelledby="chef-autres">
			<h2 id="chef-autres">Les autres manœuvres</h2>
			{#if data.autres.length > 0}
				<ListeRangees>
					{#each data.autres as m (m.id)}<li><Rangee href={lien(m)} icone="casque" titre={m.theme} sous={sous(m)} /></li>{/each}
				</ListeRangees>
			{:else}
				<Vide titre="Aucune autre manœuvre à venir." texte="Les manœuvres des autres équipes apparaîtront ici dès que le planning les annonce." gyro={false} />
			{/if}
		</section>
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
	.chef-groupe {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	.chef-carte {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.chef-quoi {
		font-weight: 700;
	}
	.chef-doux {
		color: var(--doux);
	}
	.chef-erreur {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		font-weight: 600;
		background: var(--statut-danger-fond);
		color: var(--statut-danger-texte);
		border: 1px solid var(--statut-danger-trait);
	}
</style>
