<script lang="ts">
	import ChoixMotif from '#lib/remplacements/ChoixMotif.svelte';
	import { majuscule } from '#lib/remplacements/textes.ts';
	import Bouton from '#lib/ui/Bouton.svelte';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';

	let { data, form } = $props();
</script>

<svelte:head>
	<title>Partir sans remplaçant</title>
</svelte:head>

<div class="page apres-page">
	<EnTetePage titre="Partir sans remplaçant" phrase="Un chef doit accepter. Jusque-là, vous restez prévu." retour={{ href: `/remplacements/${data.id}`, libelle: 'La demande' }} />
	<p class="apres-erreur" class:masque={!form?.message} role="alert">{form?.message ?? ''}</p>
	<form method="POST" class="apres-carte">
		<p class="apres-quand">{majuscule(data.texte)}</p>
		<p>Personne n’a pris votre demande de remplacement. Elle sera close, et vos collègues ne la verront plus.</p>
		<ChoixMotif />
		<div><Bouton type="submit">Envoyer au chef</Bouton></div>
	</form>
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
	.apres-carte {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.apres-quand {
		font-weight: 700;
	}
	.apres-erreur {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		font-weight: 600;
		background: var(--statut-danger-fond);
		color: var(--statut-danger-texte);
		border: 1px solid var(--statut-danger-trait);
	}
</style>
