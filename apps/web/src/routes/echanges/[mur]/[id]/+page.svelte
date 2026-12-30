<script lang="ts">
	import { deNom, heure } from '#lib/murs/quand.ts';
	import Retour from '#lib/ui/Retour.svelte';
	import { formatDeDate } from '@gyro-caserne/socle/dates';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto } from '$app/navigation';
	import { tick, untrack } from 'svelte';
	import { texteSuivi } from '#lib/murs/modification.ts';
	import type { Personne } from '@gyro-caserne/socle';
	import Bouton from '#lib/ui/Bouton.svelte';
	import ChampMentions from '#lib/ui/ChampMentions.svelte';
	import ChampPhoto from '#lib/ui/ChampPhoto.svelte';
	import TexteMentions from '#lib/ui/TexteMentions.svelte';
	import { pourSaisie, type Choisie } from '#lib/murs/mentions.ts';
	import Compteur from '#lib/ui/Compteur.svelte';
	import PhotosCommentaire from '#lib/ui/PhotosCommentaire.svelte';
	import Publication from '#lib/ui/Publication.svelte';
	import { reduirePhoto } from '#lib/murs/reduire-photo.ts';
	import { PHOTOS_COMMENTAIRE_MAX } from '@gyro-caserne/socle';

	let { data, form } = $props();

	const p = $derived(data.publication);
	// @ propose les collègues aux agents, pas à une personne d'un profil extérieur.
	const suggestions = $derived(data.exterieur ? null : data.mur.cle);
	const nom = (a: { prenom: string; nom: string }) => `${a.prenom} ${a.nom}`.trim();
	const quand = (iso: string) => `${formatDeDate({ day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 16)}:00Z`))}, ${heure(iso)}`;
	// Un profil extérieur qui n'a ce mur qu'en lecture ne réagit pas, mais confirme une annonce.
	const confirmer = $derived(data.estPersonne === true && !data.mur.lectureSeule);
	const agir = $derived(confirmer && data.mur.peutReagir);
	// Une seule zone annoncée par page, pour toutes les réponses des formulaires.
	const annonceSucces = $derived(form?.succes ?? '');
	const annonceEchec = $derived(form && !form.succes ? (form.message ?? '') : '');
	const retour = $derived(form?.cible === `publication:${p.id}` ? form : undefined);
	const prise = $derived(data.suivi?.priseDeConnaissance);
	// « Gérer la publication » : un geste par droit.
	const gerer = $derived(p.droits.epingler || p.droits.fermer || p.droits.modifier || p.droits.supprimer);
	const refusSuppression = $derived(form?.cible === 'supprimer' ? form.message : undefined);
	const retourGerer = $derived(form?.cible === 'gerer' ? form : undefined);
	// Supprimée, la page n'existe plus : on la remplace par le mur dans l'historique (le retour ne mène pas à une page disparue).
	// Refusée (« Je confirme » pas coché) : le message est à côté du bouton, le focus sur la case.
	const surSuppressionPublication: SubmitFunction = () => async ({ result, update }) => {
		if (result.type === 'redirect') return goto(result.location, { replaceState: true, invalidateAll: true });
		await update({ reset: false });
		await tick();
		document.querySelector<HTMLInputElement>('#gerer-publication input[name="confirmation"]')?.focus();
	};
	// Le texte à modifier, ses mentions écrites « @Julie Martin » : il suit la publication relue, sauf pendant une saisie.
	const aModifier = $derived(pourSaisie(p.texte));
	let texteModifie = $state(untrack(() => aModifier.texte));
	let mentionsModifiees = $state<Choisie[]>(untrack(() => aModifier.choisies));
	let texteLu = untrack(() => aModifier.texte);
	$effect.pre(() => {
		const nouveau = aModifier;
		untrack(() => {
			texteModifie = texteSuivi(texteModifie, texteLu, nouveau.texte);
			mentionsModifiees = [...mentionsModifiees, ...nouveau.choisies.filter((c) => !mentionsModifiees.some((m) => m.id === c.id))];
		});
		texteLu = nouveau.texte;
	});
	// Après un geste, le focus revient à son bouton (SvelteKit le remettrait en haut de la page).
	const garderFocus: SubmitFunction = ({ submitter }) => async ({ update }) => {
		await update({ reset: false });
		if (submitter?.isConnected) submitter.focus();
	};
	const relance = $derived(data.suivi?.relance);
	// « 31 ont pris connaissance, 4 pas encore. »
	const bilan = $derived(
		prise
			? `${prise.faite.length} ${prise.faite.length > 1 ? 'ont' : 'a'} pris connaissance, ${prise.manquante.length > 0 ? `${prise.manquante.length} pas encore.` : 'personne d’autre n’est attendu.'}`
			: ''
	);
	const CATEGORIES = [
		['present', 'Présents'],
		['absent', 'Absents'],
		['incertain', 'Incertains'],
		['sans_reponse', 'Sans réponse']
	] as const;

	// Commentaire refusé : le champ reprend le focus pour corriger. Publié : le nouveau commentaire, sinon le titre de la liste,
	// sinon le contenu (publication supprimée entre-temps).
	let champ = $state<HTMLTextAreaElement>();
	// svelte-ignore state_referenced_locally
	let commentaire = $state(retour?.valeurs?.texte ?? '');
	let mentionsCommentaire = $state<Choisie[]>([]);
	// Ses photos (2 au plus) sont réduites avant l'envoi ; trop nombreuses ou illisibles, l'envoi s'arrête sur le champ.
	let champPhotos = $state<HTMLInputElement>();
	let erreurPhotos = $state('');
	// Publié : le champ des photos repart vide.
	let tour = $state(0);
	const surCommentaire: SubmitFunction = async ({ formData, cancel }) => {
		erreurPhotos = '';
		const fichiers = formData.getAll('photos').filter((f): f is File => typeof f !== 'string' && f.size > 0);
		formData.delete('photos');
		try {
			if (fichiers.length > PHOTOS_COMMENTAIRE_MAX) throw new Error(`${PHOTOS_COMMENTAIRE_MAX} photos au plus`);
			for (const [i, f] of fichiers.entries()) formData.append('photos', await reduirePhoto(f), `photo-${i + 1}.jpg`);
		} catch (e) {
			erreurPhotos = e instanceof Error ? `${e.message}.` : 'Photo illisible.';
			cancel();
			await tick();
			champPhotos?.focus();
			return;
		}
		return async ({ result, update }) => {
			await update();
			await tick();
			if (result.type === 'failure') champ?.focus();
			else if (result.type === 'success') {
				tour++;
				mentionsCommentaire = [];
				await tick();
				(document.getElementById(`commentaire-${result.data?.id}`) ?? document.getElementById('titre-commentaires') ?? document.getElementById('contenu'))?.focus();
			}
		};
	};
	// Relance faite : le bouton laisse place à la trace du jour, qui prend le focus ; sinon (refus), le focus reste au bouton.
	const surRelance: SubmitFunction = () => async ({ update }) => {
		await update();
		await tick();
		document.getElementById('relance-faite')?.focus();
	};
	// Commentaire supprimé : son bouton a disparu, le focus revient au titre de la liste.
	let titre = $state<HTMLElement>();
	const surSuppression: SubmitFunction = () => async ({ update }) => {
		await update();
		if (!document.activeElement?.isConnected || document.activeElement === document.body) titre?.focus();
	};
</script>

<svelte:head>
	<title>Publication {deNom(nom(p.auteur))}</title>
</svelte:head>

<div class="vers-mur"><Retour href="/echanges/{data.mur.cle}" libelle={data.mur.nom} /></div>
<h1>Publication {deNom(nom(p.auteur))}</h1>

<div class="annonce" role="status">{annonceSucces}</div>
<div class="annonce" role="alert">{annonceEchec}</div>

<Publication {p} equipes={data.equipes} {retour} {agir} {confirmer} lectureSeule={!data.mur.peutReagir} messagerie={data.messagerie} seule animer />

<section aria-labelledby="titre-commentaires" class="bloc">
	<h2 id="titre-commentaires" tabindex="-1" bind:this={titre}>Commentaires ({data.commentaires.length})</h2>
	{#if data.commentaires.length > 0}
		<ul class="commentaires">
			{#each data.commentaires as c (c.id)}
				<li id="commentaire-{c.id}" tabindex="-1">
					<p><span class="auteur">{nom(c.auteur)}</span><span class="doux">, le {quand(c.creeLe)}</span></p>
					<p class="texte"><TexteMentions texte={c.texte} /></p>
					<PhotosCommentaire photos={c.photos} auteur={nom(c.auteur)} />
					{#if c.supprimable}
						<form method="POST" action="?/supprimerCommentaire" use:enhance={surSuppression}>
							<input type="hidden" name="id" value={p.id} />
							<input type="hidden" name="commentaire" value={c.id} />
							<button type="submit" class="petit" aria-label="Supprimer le commentaire de {nom(c.auteur)}">Supprimer</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="doux">Aucun commentaire pour l’instant.</p>
	{/if}

	{#if data.mur.lectureSeule}
		<p class="doux">Ce mur est en lecture seule. On n’y commente plus.</p>
	{:else if !data.mur.peutReagir}
		<p class="doux">Vous lisez ce mur sans y commenter.</p>
	{:else if p.commentairesFermes}
		<p class="doux">Les commentaires sont fermés.</p>
	{:else}
		<form method="POST" action="?/commenter" id="commenter" class="formulaire" enctype="multipart/form-data" use:enhance={surCommentaire}>
			<input type="hidden" name="id" value={p.id} />
			<label for="texte-commentaire">Votre commentaire</label>
			<ChampMentions id="texte-commentaire" mur={suggestions} maxlength={2000} requis decrit="texte-commentaire-compteur" bind:champ bind:valeur={commentaire} bind:choisies={mentionsCommentaire} />
			<Compteur id="texte-commentaire-compteur" valeur={commentaire} max={2000} />
			{#key tour}
				<ChampPhoto bind:champ={champPhotos} id="commenter-photos" name="photos" libelle="Photos" aide="{PHOTOS_COMMENTAIRE_MAX} au plus. Elles sont réduites avant l’envoi." appel="Ajouter des photos" accept="image/jpeg,image/webp,image/*" multiple erreur={erreurPhotos || undefined} />
			{/key}
			<Bouton type="submit">Commenter</Bouton>
		</form>
	{/if}
</section>

{#snippet noms(liste: Personne[])}<ul class="noms" role="list">{#each liste as x (x.id)}<li>{nom(x)}</li>{/each}</ul>{/snippet}

<!-- Plus de 5 noms : repliés, leur nombre en vue ; une liste courte reste ouverte. `replier` : faux dans un dépliage déjà replié. -->
{#snippet listeNoms(liste: Personne[], replier = true)}
	{#if liste.length === 0}<p>personne</p>
	{:else if replier && liste.length > 5}
		<details class="repli">
			<summary>Voir les {liste.length} noms</summary>
			{@render noms(liste)}
		</details>
	{:else}{@render noms(liste)}{/if}
{/snippet}

<!-- Les sans-réponse et leur relance : une par jour pour tous ceux qui peuvent relancer (événement, ou sondage nominatif hors événement). -->
{#snippet sansReponse(libelle: string, nombre: number, qui: string)}
	<dt class="sans-reponse-relance">
		<span>{libelle} ({nombre})</span>
		{#if relance?.par}
			<span id="relance-faite" class="relance-faite" tabindex="-1">Relancé aujourd’hui par {relance.par}</span>
		{:else if relance?.aRelancer === 0}
			<span class="relance-faite">{nombre > 0 ? 'Personne d’autre à relancer' : 'Tout le monde a répondu'}</span>
		{:else if relance && data.estPersonne}
			<form method="POST" action="?/relancer" use:enhance={surRelance}>
				<input type="hidden" name="id" value={p.id} />
				<Bouton type="submit" variante="secondaire">Relancer<span class="masque">{` les ${relance.aRelancer} ${qui} sans réponse`}</span></Bouton>
			</form>
		{/if}
	</dt>
{/snippet}

{#if data.suivi}
	<section id="suivi" aria-labelledby="titre-suivi" class="bloc">
		<h2 id="titre-suivi">Suivi</h2>
		{#if prise}
			<p>{bilan}</p>
			{#if prise.faite.length > 0}
				<details class="repli">
					<summary>Qui a pris connaissance</summary>
					{@render listeNoms(prise.faite, false)}
				</details>
			{/if}
			{#if prise.manquante.length > 0}
				<details class="repli">
					<summary>Qui n’a pas encore pris connaissance</summary>
					{@render listeNoms(prise.manquante, false)}
				</details>
			{/if}
		{/if}
		{#if data.suivi.evenement}
			<dl class="categories">
				{#each CATEGORIES as [cle, libelle] (cle)}
					<div>
						{#if cle === 'sans_reponse' && relance?.ouverte}
							{@render sansReponse(libelle, data.suivi.evenement[cle].length, relance.aRelancer > 1 ? 'convoqués' : 'convoqué')}
						{:else}
							<dt>{libelle} ({data.suivi.evenement[cle].length})</dt>
						{/if}
						<dd>{@render listeNoms(data.suivi.evenement[cle])}</dd>
					</div>
				{/each}
			</dl>
		{/if}
		{#if data.suivi.sondage}
			{@const sd = data.suivi.sondage}
			<!-- Sondage nominatif : qui a choisi chaque réponse. Hors événement, la relance porte sur lui. -->
			<h3 class="titre-sondage">Sondage{#if p.sondage}<span class="masque">{' '}: {p.sondage.question}</span>{/if}</h3>
			<dl class="categories">
				{#each sd.reponses as reponse, i (i)}
					<div>
						<dt>{reponse} ({sd.parReponse[i]?.length ?? 0})</dt>
						<dd>{@render listeNoms(sd.parReponse[i] ?? [])}</dd>
					</div>
				{/each}
				<div>
					{#if !data.suivi.evenement && relance?.ouverte}
						{@render sansReponse('Sans réponse', sd.sansReponse.length, relance.aRelancer > 1 ? 'personnes' : 'personne')}
					{:else}
						<dt>Sans réponse ({sd.sansReponse.length})</dt>
					{/if}
					<dd>{@render listeNoms(sd.sansReponse)}</dd>
				</div>
			</dl>
		{/if}
	</section>
{/if}

{#if gerer}
	<!-- Les gestes rares, en bas de la page seulement : rien de tout cela sur le mur. -->
	<section id="gerer-publication" aria-labelledby="titre-gerer" class="bloc">
		<h2 id="titre-gerer">Gérer la publication</h2>
		<!-- Annoncé par la zone unique de la page ; ici, visible près des boutons. -->
		{#if retourGerer}<p class="gerer-retour {retourGerer.succes ? 'succes' : 'echec'}">{retourGerer.succes ?? retourGerer.message}</p>{/if}
		<div class="gerer-gestes">
			{#if p.droits.epingler}
				<form method="POST" action="?/epingler" use:enhance={garderFocus}>
					<input type="hidden" name="id" value={p.id} />
					<input type="hidden" name="oui" value={p.epinglee ? '0' : '1'} />
					<Bouton type="submit" variante="secondaire">{p.epinglee ? 'Retirer l’épingle' : 'Épingler'}</Bouton>
				</form>
			{/if}
			{#if p.droits.fermer}
				<form method="POST" action="?/fermerCommentaires" use:enhance={garderFocus}>
					<input type="hidden" name="id" value={p.id} />
					<input type="hidden" name="oui" value={p.commentairesFermes ? '0' : '1'} />
					<Bouton type="submit" variante="secondaire">{p.commentairesFermes ? 'Rouvrir les commentaires' : 'Fermer les commentaires'}</Bouton>
				</form>
			{/if}
		</div>
		{#if p.droits.modifier}
			<details class="repli">
				<summary>Modifier le texte</summary>
				<form method="POST" action="?/modifier" class="formulaire" use:enhance={garderFocus}>
					<input type="hidden" name="id" value={p.id} />
					<label for="modifier-{p.id}">Texte</label>
					<ChampMentions id="modifier-{p.id}" mur={suggestions} lignes={4} maxlength={4000} requis decrit="modifier-{p.id}-compteur" bind:valeur={texteModifie} bind:choisies={mentionsModifiees} />
					<Compteur id="modifier-{p.id}-compteur" valeur={texteModifie} max={4000} />
					<Bouton type="submit">Enregistrer</Bouton>
				</form>
			</details>
		{/if}
		{#if p.droits.supprimer}
			<details class="repli" open={refusSuppression !== undefined}>
				<summary>Supprimer la publication</summary>
				<form method="POST" action="?/supprimer" class="formulaire" use:enhance={surSuppressionPublication}>
					<input type="hidden" name="id" value={p.id} />
					<p>La publication, ses photos et ses commentaires seront supprimés.</p>
					<label class="case"><input type="checkbox" name="confirmation" value="oui" /> Je confirme</label>
					{#if refusSuppression}<p class="echec">{refusSuppression}</p>{/if}
					<Bouton type="submit" variante="grave">Supprimer la publication</Bouton>
				</form>
			</details>
		{/if}
	</section>
{/if}

<style>
	.gerer-gestes {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-8);
	}
	.case {
		display: flex;
		align-items: center;
		gap: var(--espace-8);
		min-height: var(--cible);
	}
	.echec,
	.succes {
		padding: var(--espace-8) var(--espace-12);
		border-radius: var(--rayon-petit);
		border: 2px solid var(--accent);
		font-weight: 600;
	}
	.succes {
		border-color: var(--ok);
	}
	.noms {
		margin: 0;
		padding: 0;
		list-style: none;
		columns: 12rem auto;
		column-gap: var(--espace-16);
	}
	.noms li {
		break-inside: avoid;
		padding-block: 2px;
	}
	.vers-mur {
		display: flex;
		margin-bottom: var(--espace-8);
	}
	h1 {
		margin: 0 0 var(--espace-16);
		font: 700 var(--texte-24) var(--police-titre);
	}
	h2 {
		margin: 0;
		font: 700 var(--texte-20) var(--police-titre);
	}
	.bloc {
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
		margin-top: var(--espace-20);
	}
	p,
	dl,
	ul {
		margin: 0;
	}
	.commentaires {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
	}
	.commentaires li {
		padding: var(--espace-12) var(--espace-12);
		border: 1px solid var(--trait-doux);
		border-radius: var(--rayon-petit);
		background: var(--surface);
		display: flex;
		flex-direction: column;
		gap: var(--espace-4);
	}
	.auteur {
		font-weight: 700;
	}
	.doux {
		color: var(--doux);
	}
	.texte {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.petit {
		align-self: flex-start;
		min-height: var(--cible);
		padding: 0 var(--espace-16);
		border: 1px solid var(--trait);
		border-radius: var(--rayon-petit);
		background: transparent;
		color: var(--encre);
		font: 600 var(--texte-15) var(--police);
		cursor: pointer;
	}
	.formulaire {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	.formulaire > :global(button) {
		align-self: flex-start;
	}
	label {
		font-weight: 600;
	}
	summary {
		min-height: var(--cible);
		display: flex;
		align-items: center;
		font-weight: 600;
		cursor: pointer;
	}
	.titre-sondage {
		margin: var(--espace-8) 0 0;
		font: 700 var(--texte-18) var(--police-titre);
	}
	.categories {
		display: grid;
		gap: var(--espace-8);
	}
	dt {
		font-weight: 700;
	}
	.sans-reponse-relance {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--espace-8) var(--espace-12);
	}
	.relance-faite {
		color: var(--doux);
		font-weight: 400;
	}
	dd {
		margin: 0;
	}
	.annonce {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
