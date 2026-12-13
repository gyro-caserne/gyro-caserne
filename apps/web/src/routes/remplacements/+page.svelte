<script lang="ts">
	import Besoins from '#lib/gardes/Besoins.svelte';
	import CarteDemande from '#lib/remplacements/CarteDemande.svelte';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import Vide from '#lib/ui/Vide.svelte';
	import { DESSINS } from '#lib/ui/icones-roles.ts';

	let { data, form } = $props();

	const onglets = $derived(
		data.personne
			? [
					{ id: 'pour-moi', libelle: 'Pour moi', n: data.pourMoi.length },
					{ id: 'miennes', libelle: 'Mes demandes', n: 0 },
					...(data.avecValider ? [{ id: 'a-valider', libelle: 'À valider', n: data.aValider.length }] : []),
					{ id: 'historique', libelle: 'Historique', n: 0 }
				]
			: []
	);
	const liste = $derived(
		!data.personne ? [] : data.onglet === 'pour-moi' ? data.pourMoi : data.onglet === 'miennes' ? data.miennes : data.onglet === 'a-valider' ? data.aValider : data.historique
	);
	const VIDES = {
		'pour-moi': { titre: 'Aucune demande pour vous.', texte: 'Quand un collègue cherche un remplaçant et que vous êtes disponible, sa demande arrive ici et dans votre cloche.' },
		miennes: { titre: 'Aucune demande en cours.', texte: '' },
		'a-valider': { titre: 'Rien à valider.', texte: 'Quand une aptitude contrôlée manque à un remplaçant de votre équipe, la demande arrive ici.' },
		historique: { titre: 'Pas encore d’historique.', texte: 'Les demandes terminées, annulées ou expirées restent ici.' }
	} as const;
	const REMPLACER = DESSINS.remplacer;
	const annonce = $derived(form?.succes ?? (data.personne ? data.fait : null) ?? '');
</script>

<svelte:head>
	<title>Remplacements</title>
</svelte:head>

<div class="page">
	<EnTetePage
		titre="Remplacements"
		retour={{ href: '/planning', libelle: 'Planning' }}
		action={data.personne ? { href: '/remplacements/demander', libelle: 'Me faire remplacer', dessin: REMPLACER } : undefined}
	/>
	<p class="reussite" class:masque={!annonce} role="status">{annonce}</p>
	<p class="erreur" class:masque={!form?.message} role="alert">{form?.message ?? ''}</p>

	{#if !data.personne}
		<Vide titre="Réservé aux agents." texte="Le super administrateur n’a pas d’astreinte." />
	{:else}
		<!-- Les gardes non armées où agir ; le retour d'un geste s'affiche en haut de la page, comme les autres. -->
		<Besoins besoins={data.besoins ?? []} />
		{#if data.polyvalent}
			<!-- Le renfort polyvalent : toutes les gardes des 7 jours, pas seulement celles à armer. -->
			<a class="remplacements-rejoindre lien-secondaire" href="/remplacements/rejoindre">Rejoindre une garde</a>
		{/if}
		<nav class="segments onglets" aria-label="Remplacements">
			{#each onglets as o (o.id)}
				<a href="?onglet={o.id}" aria-current={data.onglet === o.id ? 'page' : undefined}>{o.libelle}{#if o.n > 0}<span class="compte"><span class="masque"> : </span>{o.n}</span>{/if}</a>
			{/each}
		</nav>
		{#if liste.length === 0 && data.onglet === 'miennes'}
			<section class="deroule" aria-labelledby="titre-deroule">
				<h2 id="titre-deroule">Aucune demande en cours. Comment ça marche ?</h2>
				<ol>
					<li>Vous choisissez les jours de votre astreinte où vous ne pouvez pas être là.</li>
					<li>Un collègue libre accepte : tous les disponibles, ou celui que vous avez choisi.</li>
					<li>Votre chef de garde est prévenu, et chacun met à jour sa disponibilité dans l’appli du SDIS.</li>
				</ol>
			</section>
		{:else if liste.length === 0}
			<Vide titre={VIDES[data.onglet].titre} texte={VIDES[data.onglet].texte} />
		{:else}
			<ul role="list" class="lignes">
				{#each liste as v (v.id)}
					<li><CarteDemande {v} niveau={2} ligne /></li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

<style>
	/* Quatre onglets : à la ligne plutôt qu'à faire défiler, pour qu'aucun ne se cache. */
	.onglets {
		flex-wrap: wrap;
	}
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
	}
	p {
		margin: 0;
	}
	.compte {
		min-width: 1.5em;
		padding: 0 var(--espace-6);
		border-radius: 999px;
		background: var(--rouge);
		color: var(--sur-rouge);
		font-size: var(--texte-14);
		text-align: center;
	}
	.deroule {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--espace-12);
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.deroule h2 {
		margin: 0;
		font: 700 var(--texte-20) var(--police-titre);
	}
	.deroule ol {
		margin: 0;
		padding-left: 1.4em;
		display: flex;
		flex-direction: column;
		gap: var(--espace-4);
	}
	.reussite,
	.erreur {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		font-weight: 600;
	}
	.reussite {
		background: var(--statut-ok-fond);
		color: var(--statut-ok-texte);
		border: 1px solid var(--statut-ok-trait);
	}
	.erreur {
		background: var(--statut-danger-fond);
		color: var(--statut-danger-texte);
		border: 1px solid var(--statut-danger-trait);
	}
	@media (min-width: 1024px) {
		.page {
			max-width: var(--largeur-liste);
			margin-inline: auto;
		}
	}
</style>
