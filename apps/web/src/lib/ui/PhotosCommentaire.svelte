<script lang="ts">
	import { deNom } from '#lib/murs/quand.ts';

	// Les photos d'un commentaire, en petit sous son texte : une galerie à elles, que la visionneuse enchaîne.
	let { photos, auteur }: { photos: number[]; auteur: string } = $props();
</script>

{#if photos.length > 0}
	<ul class="commentaire-photos" data-galerie>
		{#each photos as id, i (id)}
			<li><a href="/echanges/photo/{id}" data-visionneuse><img src="/echanges/photo/{id}" alt="Photo {i + 1} sur {photos.length} du commentaire {deNom(auteur)}" loading="lazy" /></a></li>
		{/each}
	</ul>
{/if}

<style>
	.commentaire-photos {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-6);
	}
	.commentaire-photos a {
		display: block;
		border-radius: var(--rayon-petit);
	}
	.commentaire-photos img {
		display: block;
		width: 88px;
		height: 88px;
		object-fit: cover;
		border-radius: var(--rayon-petit);
		background: var(--fond);
	}
</style>
