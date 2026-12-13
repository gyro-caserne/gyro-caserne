<script lang="ts">
	import CarteDemande from '#lib/remplacements/CarteDemande.svelte';
	import Frise from '#lib/remplacements/Frise.svelte';
	import BarrePeriode from '#lib/remplacements/BarrePeriode.svelte';
	import PrendrePartie from '#lib/remplacements/PrendrePartie.svelte';
	import { frise, majuscule, phraseIssue, titreDemande } from '#lib/remplacements/textes.ts';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import Visage from '#lib/ui/Visage.svelte';
	import { pluriel } from '#lib/pluriel.ts';

	let { data, form } = $props();
	// Sans `reduite`, la demande est là : `v` n'est lu que dans ce cas.
	const v = $derived(data.demande!);
	const nom = (q: { prenom: string; nom: string }) => `${q.prenom} ${q.nom}`.trim();
	const envoyee = $derived(data.envoyee && v.moi === 'demandeur');
	const groupes = $derived(
		[
			{ titre: 'Sans validation', phrase: 'Rien ne leur manque.', agents: data.disponibles.filter((a) => a.aptitudes) },
			v.court
				? { titre: 'Le chef de garde sera prévenu', phrase: 'Il leur manque une de vos aptitudes contrôlées. Il pourra refuser.', agents: data.disponibles.filter((a) => !a.aptitudes) }
				: { titre: 'À faire valider par le chef', phrase: 'Il leur manque une de vos aptitudes contrôlées.', agents: data.disponibles.filter((a) => !a.aptitudes) }
		].filter((g) => g.agents.length > 0)
	);
	const sdis = $derived(v.etat === 'conclue' && v.genre !== 'manoeuvre' && (v.moi === 'demandeur' || v.moi === 'remplacant'));
</script>

<svelte:head>
	<title>{data.reduite ? 'Remplacement' : titreDemande(v)}</title>
</svelte:head>

{#if data.reduite}
	<!-- Une demande reçue puis tranchée sans l'agent : ce qu'elle est devenue, rien de plus. -->
	<div class="page">
		<EnTetePage titre="Remplacement" retour={{ href: '/remplacements', libelle: 'Remplacements' }} />
		<section class="carte issue" aria-label="Ce qu’est devenue la demande">
			<p class="phrase">{phraseIssue(data.reduite)}</p>
			{#if data.reduite.texte}<p class="doux">{majuscule(data.reduite.texte)}</p>{/if}
		</section>
	</div>
{:else}
	<div class="page">
		<EnTetePage titre={v.auChef ? 'Demande au chef' : v.court ? 'Remplacement court' : v.genre === 'remplacement' ? 'Remplacement' : 'Échange'} retour={{ href: '/remplacements', libelle: 'Remplacements' }} />
		<p class="reussite" class:masque={!form?.succes && !envoyee} role="status">{form?.succes ?? (envoyee ? (v.auChef ? 'Demande envoyée. Vous serez prévenu de la réponse du chef.' : v.genre === 'remplacement' ? 'Demande envoyée. Vous serez prévenu dès qu’un collègue répond.' : 'Échange proposé. Vous serez prévenu de sa réponse.') : '')}</p>
		<p class="erreur" class:masque={!form?.message} role="alert">{form?.message ?? ''}</p>

		<section class="carte" aria-labelledby="titre-frise">
			<h2 id="titre-frise" class="masque">Où en est la demande</h2>
			<Frise pas={frise(v)} />
		</section>

		{#if sdis}
			<p class="sdis"><strong>À faire :</strong> mettez à jour votre disponibilité dans l’appli du SDIS. C’est elle qui fait foi pour l’alerte.</p>
		{/if}

		<!-- D'une demande à l'autre (lien « Voir la partie de… »), la carte repart de zéro, choix d'une partie compris. -->
		{#key v.id}
		<CarteDemande {v} detail={false} niveau={2} partieOuverte={!v.gestes.accepter || data.partie}>
			{#snippet partie()}
				{#if v.partage}
					<PrendrePartie id={v.id} libres={v.partage.libresPourMoi} toutLeReste={v.partage.libresPourMoi.length === v.partage.reste.length && v.partage.libresPourMoi.every((p, i) => p.debut === v.partage!.reste[i]?.debut && p.fin === v.partage!.reste[i]?.fin)} />
				{/if}
			{/snippet}
		</CarteDemande>
		{/key}

		{#if v.partage && (v.partage.parties.length > 0 || v.gestes.prendrePartie)}
			<section class="carte partage" aria-labelledby="titre-partage">
				<h2 id="titre-partage" class="rubrique">Qui prend quoi</h2>
				<BarrePeriode partage={v.partage} creneau={v.creneau} />
				{#if v.moi === 'demandeur' || v.moi === 'valideur'}
					<ul role="list" class="parties">
						{#each v.partage.parties as x (x.id)}<li><a href="/remplacements/{x.id}">Voir la partie de {x.prenom} {x.nom}</a></li>{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if v.origineId}
			<p class="doux"><a href="/remplacements/{v.origineId}">Voir toute la demande</a>, partagée entre plusieurs collègues.</p>
		{/if}

		{#if v.moi === 'demandeur' && v.ouverte && v.etat === 'attente'}
			<section class="disponibles" aria-labelledby="titre-disponibles">
				<h2 id="titre-disponibles" class="rubrique">Disponibles{#if data.disponibles.length}{' '}<span class="compte">{data.disponibles.length}</span>{/if}</h2>
				{#each groupes as g (g.titre)}
					<section class="carte groupe" aria-label={g.titre}>
						<h3>{g.titre} <span class="compte">{g.agents.length}</span></h3>
						<p class="doux">{g.phrase}</p>
						<ul role="list">
							{#each g.agents as a (a.id)}
								<li><Visage prenom={a.prenom} nom={a.nom} couleur={null} taille={30} /><span>{nom(a)}</span></li>
							{/each}
						</ul>
					</section>
				{:else}
					<p class="carte">Personne n’est disponible sur ces périodes pour le moment.</p>
				{/each}
			</section>
			{#if data.recue !== null}<p class="doux">Demande envoyée à {pluriel(data.recue, 'collègue')}, prévenus en même temps.</p>{/if}
		{/if}

		{#if v.moi === 'demandeur' && v.choisis.length > 0 && v.gestes.ouvrir}
			<section class="carte choisis" aria-labelledby="titre-choisis">
				<h2 id="titre-choisis" class="rubrique">Collègues choisis <span class="compte">{v.choisis.length}</span></h2>
				<ul role="list">
					{#each v.choisis as a (a.id)}
						<li><Visage prenom={a.prenom} nom={a.nom} couleur={null} taille={30} /><span>{nom(a)}{#if data.refuses.includes(a.id)}<span class="doux">{' '}a refusé</span>{/if}</span></li>
					{/each}
				</ul>
				<p class="doux">{data.autresLibres > 0 ? `Personne d’autre ne la voit. ${pluriel(data.autresLibres, 'autre collègue est libre', 'autres collègues sont libres')}. « Ouvrir à tous » les prévient en même temps.` : 'Personne d’autre ne la voit. Aucun autre collègue n’est libre pour l’instant.'}</p>
			</section>
		{/if}

		{#if data.valideurs.length > 0 && v.auChef && v.etat === 'a_valider'}
			<p class="doux">Peuvent répondre : {data.valideurs.map(nom).join(', ')}.</p>
		{:else if data.valideurs.length > 0 && v.genre !== 'manoeuvre' && !v.auChef}
			<p class="doux">{v.etat === 'a_valider' ? 'Valide' : 'Informé'} : {data.valideurs.map(nom).join(', ')}.</p>
		{/if}
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		max-width: var(--largeur-liste);
		margin-inline: auto;
	}
	p {
		margin: 0;
	}
	.doux {
		color: var(--doux);
	}
	.issue {
		display: flex;
		flex-direction: column;
		gap: var(--espace-4);
	}
	.phrase {
		font-weight: 600;
	}
	.carte {
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.disponibles,
	.groupe,
	.partage,
	.choisis {
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
	}
	.parties {
		display: flex;
		flex-direction: column;
		gap: var(--espace-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.rubrique,
	h3 {
		display: flex;
		align-items: center;
		gap: var(--espace-8);
		margin: 0;
	}
	h3 {
		font: 700 var(--texte-16) var(--police-titre);
	}
	.compte {
		min-width: 24px;
		height: 24px;
		padding: 0 var(--espace-8);
		border-radius: var(--rayon-bouton);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--statut-neutre-fond);
		color: var(--encre);
		font: 700 var(--texte-14) var(--police);
	}
	/* Des noms à lire, sans geste : ils tiennent sur plusieurs colonnes dès que la place le permet. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: var(--espace-8) var(--espace-12);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		align-items: center;
		gap: var(--espace-8);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.sdis {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-grand);
		background: var(--statut-info-fond);
		color: var(--statut-info-texte);
		border: 1px solid var(--statut-info-trait);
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
</style>
