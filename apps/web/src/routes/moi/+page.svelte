<script lang="ts">
	import { DESSINS } from '#lib/ui/icones-roles.ts';
	import { oublierBrouillons } from '#lib/messagerie/fil.ts';
	import { oublierCetAppareil } from '#lib/push.ts';
	import { sousRemplacements } from '#lib/remplacements/textes.ts';

	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import IconeRole from '#lib/ui/IconeRole.svelte';
	import ListeRangees from '#lib/ui/ListeRangees.svelte';
	import Rangee from '#lib/ui/Rangee.svelte';
	import Visage from '#lib/ui/Visage.svelte';
	import BlocAnciennete from '#lib/ui/BlocAnciennete.svelte';
	import Bouton from '#lib/ui/Bouton.svelte';

	let { data, form } = $props();

	const id = $derived(data.identite);
	// En partant, ni les brouillons ni les notifications de ce compte ne restent sur l'appareil (il peut être partagé).
	let partir = false;
	async function deconnecter(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		oublierBrouillons();
		if (partir) return;
		e.preventDefault();
		const formulaire = e.currentTarget;
		await oublierCetAppareil().catch(() => {});
		partir = true;
		formulaire.requestSubmit();
	}
	// Le dépliage de « Me déconnecter de tous mes appareils » : ouvert par son bouton, refermé par « Annuler ».
	// Ouvert d'emblée quand le serveur a refusé, pour montrer pourquoi.
	let partout = $derived(!!form?.message);
	let bouton: HTMLElement | undefined = $state();
	// « Annuler » referme et rend le focus au bouton qui avait ouvert.
	function annuler() {
		partout = false;
		bouton?.focus();
	}

	// Une personne extérieure (retraité, réserve citoyenne) n'a ni grade ni équipe à montrer.
	const details = $derived(id && !data.exterieur ? [id.grade, id.equipe?.nom].filter(Boolean).join(', ') : '');
</script>

<svelte:head>
	<title>Moi</title>
</svelte:head>

<div class="page">
	<EnTetePage titre="Moi" />

	<section class="carte" aria-label="Mon identité">
		{#if id}
			<Visage prenom={id.prenom} nom={id.nom} couleur={id.equipe?.couleur ?? null} taille={52} />
			<div class="qui">
				<p class="nom">{id.prenom} {id.nom}</p>
				{#if details || id.role}<p class="doux">{details || id.role}</p>{/if}
				{#if data.aptitudes?.length}
					<p class="aptitudes">Aptitudes : {data.aptitudes.map((a) => (a.valide ? a.nom : `${a.nom} (pas valable aujourd’hui)`)).join(', ')}</p>
				{/if}
			</div>
		{:else if !data.estPersonne}
			<IconeRole icone="cle" taille={52} />
			<div class="qui">
				<p class="nom">Super administrateur</p>
				<p class="doux">Tout le centre, sans fiche d’agent.</p>
			</div>
		{:else}
			<IconeRole icone="groupe" dessin={DESSINS.profil} taille={52} />
			<div class="qui"><p class="nom">Mon compte</p></div>
		{/if}
	</section>

	<!-- Son ancienneté de service ; rien pour une personne extérieure. Sans date d'engagement, la carte mène à Mon profil, où il la saisit. -->
	{#if data.anciennete && !data.exterieur}<BlocAnciennete a={data.anciennete} saisir={data.estPersonne ? '/profil' : undefined} />{/if}

	<ListeRangees>
		<!-- Le super administrateur n'a pas de fiche : pas de « Mon profil ». -->
		{#if data.estPersonne}
			<li><Rangee href="/profil" titre="Mon profil" sous="Surnom, téléphone, contact d’urgence" /></li>
			<!-- Le planning et ses suites : pas pour une personne extérieure, qui y serait refusée. -->
			{#if !data.exterieur}
				<!-- Une seule entrée : demander, répondre, suivre (et valider pour un chef). « Me faire remplacer » est en haut de la page. -->
				<li><Rangee href="/remplacements" titre="Remplacements" sous={sousRemplacements(data.compteRemplacements ?? { aRepondre: 0, aValider: 0 })} /></li>
				<li><Rangee href="/moi/vacances" titre="Mes vacances" sous="Mes dates d’été, ou disponible tout l’été" /></li>
				<li><Rangee href="/moi/agenda" titre="Ajouter à mon agenda" sous="Mes astreintes et manœuvres dans l’agenda du téléphone" /></li>
			{/if}
			<li><Rangee href="/moi/notifications" titre="Notifications" /></li>
		{/if}
		<!-- Cachée dans l'appli installée (ouverte en plein écran), sans attendre JavaScript. -->
		<li class="installer"><Rangee href="/moi/installer" titre="Installer l’appli" sous="Sur l’écran d’accueil, avec les notifications" /></li>
		<li><Rangee href="/affichage" titre="Affichage" /></li>
		<li><Rangee href="/donnees" titre="Vos données" sous="Ce qui est gardé, où, combien de temps" /></li>
	</ListeRangees>

	<!-- Un téléphone perdu, prêté ou partagé : tous les appareils se déconnectent d'un coup. Facile à défaire : on se reconnecte. -->
	<div class="sorties">
		<form method="POST" action="?/deconnecter" onsubmit={deconnecter}>
			<button type="submit" class="sortir"
				><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={DESSINS.sortir} /></svg>Se déconnecter</button
			>
		</form>
		<details class="plus" open={partout} ontoggle={(e) => (partout = e.currentTarget.open)}>
			<summary bind:this={bouton}>Me déconnecter de tous mes appareils</summary>
			<form method="POST" action="?/deconnecterPartout" class="partout" onsubmit={deconnecter}>
				<p>Vous serez déconnecté de tous vos appareils, y compris celui-ci. Les notifications s’arrêteront sur chacun.</p>
				{#if form?.message}<p class="erreur" role="alert">{form.message}</p>{/if}
				<input type="hidden" name="confirmation" value="oui" />
				<div class="choix">
					<Bouton type="submit">Déconnecter partout</Bouton>
					<Bouton variante="secondaire" onclick={annuler}>Annuler</Bouton>
				</div>
			</form>
		</details>
	</div>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--espace-20);
		max-width: var(--largeur-lecture);
		margin-inline: auto;
	}
	.carte {
		display: flex;
		align-items: center;
		gap: var(--espace-16);
		padding: var(--espace-16);
		border: 1px solid transparent;
		border-radius: var(--rayon-grand);
		background: var(--surface);
		/* Un liseré à la couleur de l'équipe, quand il y en a une. */
		box-shadow: var(--ombre-carte);
	}
	.qui {
		min-width: 0;
	}
	.qui p {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.aptitudes {
		margin-top: var(--espace-4) !important;
		font-size: var(--texte-15);
		font-weight: 600;
	}
	.nom {
		font: 700 var(--texte-24)/1.15 var(--police-titre);
	}
	@media (display-mode: standalone) {
		.installer {
			display: none;
		}
		/* Super administrateur : la ligne cachée était la première de la carte. */
		.installer:first-child + :global(li) {
			border-top: 0;
		}
	}
	/* Les deux sorties côte à côte ; la confirmation dépliée prend toute la largeur, en dessous. */
	.sorties {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: flex-start;
		gap: var(--espace-12);
		margin-top: var(--espace-8);
	}
	.sorties > details[open] {
		display: flex;
		flex-direction: column;
		align-items: center;
		flex-basis: 100%;
	}
	.partout {
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
		align-self: stretch;
		padding: var(--espace-16);
		border-radius: var(--rayon-grand);
		background: var(--surface);
	}
	.partout p {
		margin: 0;
	}
	.choix {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-12);
	}
	.erreur {
		color: var(--statut-danger-texte);
		font-weight: 600;
	}
	.sortir {
		min-height: var(--cible);
		display: inline-flex;
		align-items: center;
		gap: var(--espace-8);
		padding: 0 var(--espace-16);
		border: 0;
		border-radius: var(--rayon-bouton);
		background: none;
		color: var(--accent);
		font: 600 var(--texte-16) var(--police);
		cursor: pointer;
	}
	@media (hover: hover) and (pointer: fine) {
		.sortir:hover {
			background: var(--statut-danger-fond);
			text-decoration: underline;
		}
	}
</style>
