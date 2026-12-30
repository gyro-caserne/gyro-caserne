<script lang="ts">
	import { formatDeDate } from '@gyro-caserne/socle/dates';
	import { pluriel } from '#lib/pluriel.ts';
	import type { PublicationVue } from '@gyro-caserne/socle';
	import { onMount, tick, untrack } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import GyroDuMoment from '#lib/gyro/GyroDuMoment.svelte';
	import { lireAffichageContexte } from '#lib/gyro/niveau.ts';
	import { detailsPdf } from '#lib/murs/fichiers.ts';
	import { deNom, heure, leEtHeure, quand as quandBref } from '#lib/murs/quand.ts';
	import { DESSINS, ICONES_ROLES } from './icones-roles.ts';
	import { aReplier, surveillerRepli } from './repli.ts';
	import Pastille from './Pastille.svelte';
	import PhotosCommentaire from './PhotosCommentaire.svelte';
	import TexteMentions from './TexteMentions.svelte';
	import Sondage from './Sondage.svelte';
	import TuileDate from './TuileDate.svelte';
	import Visage from './Visage.svelte';

	let {
		p,
		equipes = [],
		retour,
		agir = false,
		confirmer = agir,
		lectureSeule = false,
		seule = false,
		animer = false,
		messagerie = false
	}: {
		p: PublicationVue;
		equipes?: { id: number; nom: string }[];
		retour?: { succes?: string; message?: string };
		// `agir` : la personne peut aimer, répondre, voter (elle a une fiche et le mur n'est pas en lecture seule).
		agir?: boolean;
		// `confirmer` : elle peut dire qu'elle a pris connaissance, même là où elle ne fait que lire (profil extérieur).
		confirmer?: boolean;
		lectureSeule?: boolean;
		// Sur la page de la publication : ses commentaires y sont en entier.
		seule?: boolean;
		// Gyro du bravo s'anime à l'arrivée : un seul par page.
		animer?: boolean;
		// La personne a la messagerie : « Répondre en privé » à l'auteur.
		messagerie?: boolean;
	} = $props();

	const affichage = lireAffichageContexte();
	const REPONSES = [
		['present', 'Présent'],
		['absent', 'Absent'],
		['incertain', 'Incertain']
	] as const;
	// Les dates sont enregistrées à l'heure de Paris : on les lit telles quelles.
	const date = (iso: string, options: Intl.DateTimeFormatOptions) => formatDeDate({ ...options, timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 16)}:00Z`));
	const quand = (iso: string) => `${date(iso, { day: 'numeric', month: 'long' })}, ${heure(iso)}`;
	const nom = (a: { prenom: string; nom: string }) => `${a.prenom} ${a.nom}`.trim();
	// Au nom d'un comité : le comité signe, la personne est dite dessous (« par Julie Martin »).
	const auteur = $derived(p.comite?.nom ?? nom(p.auteur));
	const convoques = $derived(
		!p.evenement || p.evenement.convoques === 'tous' ? 'tout le mur' : p.evenement.convoques.map((id) => equipes.find((e) => e.id === id)?.nom ?? 'équipe archivée').join(', ')
	);
	const lien = $derived(`/echanges/${p.cle}/${p.id}`);
	// Le suivi (auteur, modérateurs, et qui suit les activités du planning) : la ligne de présence ou de confirmation y mène ; sur la page de la publication, il est plus bas.
	const suivi = $derived(p.droits.suivre ? (seule ? '#suivi' : `${lien}#suivi`) : null);
	// Qui peut gérer la publication y accède toujours depuis le mur, même quand rien d'autre n'y mène.
	const gerer = $derived(!seule && (p.droits.epingler || p.droits.fermer || p.droits.modifier || p.droits.supprimer));
	const prive = $derived(messagerie && p.auteur.ecrireA !== null ? `/echanges/messages/a/${p.auteur.ecrireA}?publication=${p.id}` : null);
	const auteurDeLAnnonce = $derived(p.droits.modifier);
	const bravo = $derived(p.type === 'bravo');
	const prise = $derived(p.priseDeConnaissance);
	// « J'aime » devient « Applaudir » sur un bravo : même donnée.
	const aimer = $derived(bravo ? 'Applaudir' : 'J’aime');
	const aimes = $derived(bravo ? pluriel(p.jaime, 'applaudissement') : `${p.jaime} j’aime`);
	const commentaires = $derived(`${pluriel(p.commentaires, 'commentaire')}${p.commentairesFermes ? ', commentaires fermés' : ''}`);

	// Un texte long se replie, sur un mur seulement : sans JavaScript il reste entier, et la page de la publication le montre en entier.
	let texte = $state<HTMLElement>();
	let mesure = $state(false);
	let longue = $state(false);
	let deplie = $state(false);
	// Déplié par l'agent, on n'y touche plus.
	async function mesurer() {
		if (seule || deplie || !texte) return;
		mesure = true;
		await tick();
		if (!texte) return;
		longue = aReplier(texte, parseFloat(getComputedStyle(texte).lineHeight) || 0);
		mesure = longue;
	}
	// À l'arrivée et quand le texte change (modifié) ; puis polices chargées et largeur changée.
	$effect(() => {
		void p.texte;
		untrack(() => void mesurer());
	});
	onMount(() => (seule || !texte ? undefined : surveillerRepli(texte, mesurer)));

	// Après un geste, SvelteKit remet le focus en haut de la page : on le rend à son bouton ; si le bouton a disparu
	// (vote, prise de connaissance), à la publication.
	let carte = $state<HTMLElement>();
	const garderFocus: SubmitFunction = ({ submitter }) => async ({ update }) => {
		await update();
		if (submitter?.isConnected) submitter.focus();
		else carte?.focus();
	};
</script>

{#snippet versSuivi()}
	<span class="masque">{', voir le suivi'}</span>
	<svg class="chevron" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg>
{/snippet}

{#snippet corps()}
	<div class="publication-corps">
		<p class="texte publication-texte" class:replie={mesure && !deplie} id="texte-{p.id}" bind:this={texte}><TexteMentions texte={p.texte} /></p>
		{#if longue}<button type="button" class="lire-suite" aria-expanded={deplie ? 'true' : 'false'} aria-controls="texte-{p.id}" onclick={() => (deplie = !deplie)}>{deplie ? 'Réduire le texte' : 'Lire la suite'}</button>{/if}
	</div>
{/snippet}

{#snippet signature()}
	<span class="doux">{p.comite ? `par ${nom(p.auteur)}, ` : p.auteur.role ? `${p.auteur.role}, ` : ''}<time datetime={p.creeLe}>{quandBref(p.creeLe)}</time>{p.modifieeLe && !p.modifieePar ? ', modifiée' : ''}</span>
{/snippet}

<article id="publication-{p.id}" class="publication {p.type}" class:a-confirmer={prise} aria-labelledby="auteur-{p.id}" tabindex="-1" bind:this={carte}>
	{#if prise}
		<p class="bandeau">
			<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3l5 5-4 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z" /></svg>
			{p.epinglee ? 'Annonce épinglée, à lire et confirmer' : 'Annonce à lire et confirmer'}
		</p>
	{/if}
	{#if bravo && affichage.niveau !== 'sobre'}
		<svg class="confettis" aria-hidden="true" width="100%" height="120" viewBox="0 0 390 120" preserveAspectRatio="xMinYMin slice">
			<circle cx="30" cy="20" r="4" fill="#e3262b" /><rect x="300" y="14" width="10" height="5" rx="2" fill="#1d9bd8" transform="rotate(30 305 16)" />
			<circle cx="250" cy="30" r="3" fill="#62ad3f" /><rect x="120" y="8" width="10" height="5" rx="2" fill="#ec5fa6" transform="rotate(-20 125 10)" />
			<circle cx="360" cy="52" r="3" fill="#f4c400" /><rect x="190" y="40" width="9" height="4" rx="2" fill="#f4c400" transform="rotate(15 194 42)" />
		</svg>
	{/if}

	<div class="contenu">
		{#if bravo}
			<div class="tete-bravo">
				<GyroDuMoment tenue="victoire" taille={72} decoratif enMouvement={animer} />
				<span class="colonne">
					<span class="bravo-titre">Bravo !</span>
					<span><strong id="auteur-{p.id}">{auteur}</strong> {@render signature()}</span>
				</span>
				{#if p.epinglee}<Pastille ton="info">Épinglée</Pastille>{/if}
			</div>
		{:else}
			<p class="entete">
				{#if p.auteur.appli || p.comite}
					<!-- L'appli et un comité signent de leur icône, jamais d'initiales. -->
					<span class="icone-appli" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d={ICONES_ROLES[p.comite?.icone ?? 'calendrier']} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg></span>
				{:else}
					<Visage prenom={p.auteur.prenom} nom={p.auteur.nom} couleur={p.auteur.couleur} />
				{/if}
				<span class="colonne">
					<strong id="auteur-{p.id}">{auteur}</strong>
					{@render signature()}
					{#if p.modifieePar}<span class="doux">Modifiée par {p.modifieePar.nom}, {leEtHeure(p.modifieePar.le)}</span>{/if}
				</span>
				{#if p.epinglee && !prise}<Pastille ton="info">Épinglée</Pastille>{/if}
				{#if p.annulee}<Pastille ton="danger">Annulée</Pastille>{:else if p.type === 'evenement'}<Pastille ton="info">Événement</Pastille>{:else if p.type === 'annonce' && !prise}<Pastille ton="alerte">Annonce</Pastille>{/if}
			</p>
		{/if}

		{#if p.evenement}
			{@const e = p.evenement}
			<!-- L'en-tête de l'événement : quand, où et qui, à côté de la tuile ; le texte dessous, pleine largeur. -->
			<div class="rdv">
				<TuileDate iso={e.debut} />
				<span class="colonne">
					<span class="quand-ou">{heure(e.debut)}{e.fin ? ` à ${heure(e.fin)}` : ''}, {e.lieu}</span>
					<span class="doux">Convoqués : {convoques}{e.convoque ? ' (vous l’êtes)' : ''}</span>
					{#if e.moment === 'enCours' && !p.annulee}<span><Pastille ton="ok">En cours</Pastille></span>{/if}
				</span>
			</div>
			{@render corps()}
			<svelte:element this={suivi ? 'a' : 'p'} href={suivi} class="presents" class:vers-suivi={suivi}>
				{#if e.presents.length > 0}
					<span class="visages">{#each e.presents as v, i (i)}<Visage prenom={v.prenom} nom={v.nom} couleur={v.couleur} taille={30} />{/each}</span>
				{/if}
				<!-- Le chevron au bout du texte : ils passent à la ligne ensemble. -->
				<span class="compte"><span class="doux">{pluriel(e.compte.present, 'présent')}, {pluriel(e.compte.absent, 'absent')}, {pluriel(e.compte.incertain, 'incertain')}</span>{#if suivi}{@render versSuivi()}{/if}</span>
			</svelte:element>
			<!-- Commencé, on n'y répond plus (le serveur refuse). -->
			{#if agir && e.convoque && !p.annulee && e.moment === 'avenir'}
				<form method="POST" action="?/repondre" use:enhance={garderFocus}>
					<input type="hidden" name="id" value={p.id} />
					<div role="group" aria-label="Votre réponse" class="segments reponses">
						{#each REPONSES as [valeur, libelle] (valeur)}
							<button type="submit" name="reponse" value={valeur} aria-pressed={e.reponse === valeur}>{libelle}</button>
						{/each}
					</div>
				</form>
			{/if}
		{:else}
			{@render corps()}
		{/if}

		{#if p.sondage}<Sondage id={p.id} sondage={p.sondage} agir={agir && (p.evenement?.convoque ?? true)} nonConvoque={p.evenement?.convoque === false} planning={p.auteur.appli === true} {garderFocus} />{/if}

		{#if prise}
			{#if prise.attendues > 0}
				<svelte:element this={suivi ? 'a' : 'p'} href={suivi} class="lecture" class:vers-suivi={suivi}>
					<span class="jauge" aria-hidden="true"><span style:width="{Math.round((prise.faites * 100) / prise.attendues)}%"></span></span>
					<span class="doux">{prise.faites} sur {prise.attendues} {prise.attendues === 1 ? 'a' : 'ont'} confirmé</span>
					{#if suivi}{@render versSuivi()}{/if}
				</svelte:element>
			{:else if suivi}
				<!-- Personne n'est attendu : le suivi reste à portée de qui le voit. -->
				<a href={suivi} class="lecture vers-suivi"><span class="doux">Aucune confirmation attendue</span>{@render versSuivi()}</a>
			{/if}
			{#if prise.le}
				<p class="fait">Vous avez pris connaissance le {quand(prise.le)}.</p>
			{:else if confirmer && !auteurDeLAnnonce}
				<form method="POST" action="?/prendreConnaissance" use:enhance={garderFocus}>
					<input type="hidden" name="id" value={p.id} />
					<button type="submit" class="confirmer">J’ai pris connaissance</button>
				</form>
			{:else}
				<p class="doux">Prise de connaissance demandée.</p>
			{/if}
		{/if}
	</div>

	{#if p.photos.length > 0}
		<!-- Une galerie : la visionneuse enchaîne ses photos. -->
		<ul class="mosaique mosaique-{Math.min(p.photos.length, 4)}" data-galerie>
			{#each p.photos as id, i (id)}
				<li><a href="/echanges/photo/{id}" data-visionneuse><img src="/echanges/photo/{id}" alt="Photo {i + 1} sur {p.photos.length}, publiée par {auteur}" loading="lazy" /></a></li>
			{/each}
		</ul>
	{/if}

	{#if p.pdf}
		<!-- La visionneuse l'ouvre sans quitter la page (data-pdf, son nom) ; sans JavaScript, le PDF s'ouvre dans un nouvel onglet. -->
		<a class="carte-pdf" href="/echanges/pdf/{p.id}" target="_blank" rel="noopener" data-pdf={p.pdf.nom}>
			{#if p.pdf.apercu}<img src="/echanges/pdf/{p.id}/apercu" alt="" loading="lazy" />{/if}
			<span class="carte-pdf-ligne">
				<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={DESSINS.fichier} /></svg>
				<span class="carte-pdf-texte"><span class="carte-pdf-nom">{p.pdf.nom}</span><span class="carte-pdf-details"><span class="masque">{', '}</span>{detailsPdf(p.pdf)}</span><span class="masque">, PDF</span></span>
			</span>
		</a>
	{/if}

	<div class="pied">
		<div class="reactions">
			{#if agir}
				<form method="POST" action="?/aimer" use:enhance={garderFocus}>
					<input type="hidden" name="id" value={p.id} />
					<input type="hidden" name="oui" value={p.jaimeParMoi ? '0' : '1'} />
					<button type="submit" class="pilule aimer" aria-pressed={p.jaimeParMoi}>{aimer} <span class="nombre">{p.jaime}</span></button>
				</form>
			{/if}
			{#if !seule}
				{#if p.commentaires > 2}
					<a class="pilule" href={lien}>Voir les {p.commentaires} commentaires</a>
				{:else if !p.commentairesFermes && !lectureSeule}
					<a class="pilule" href="{lien}#commenter">Commenter</a>
				{/if}
			{/if}
			{#if gerer}<a class="pilule publication-gerer" href="{lien}#gerer-publication" aria-label="Gérer la publication {deNom(auteur)}">Gérer</a>{/if}
			{#if prive}<a class="pilule publication-prive" href={prive} aria-label="Répondre en privé à {nom(p.auteur)}">Répondre en privé</a>{/if}
			{#if !agir || p.commentaires > 0 || p.commentairesFermes}<span class="doux">{agir ? commentaires : `${aimes}, ${commentaires}`}</span>{/if}
		</div>

		{#if !seule && p.derniersCommentaires.length > 0}
			<ul class="commentaires" aria-label="Derniers commentaires">
				{#each p.derniersCommentaires as c (c.id)}
					<li><span class="auteur">{nom(c.auteur)}</span><span class="doux">, le {quand(c.creeLe)}</span><p class="texte"><TexteMentions texte={c.texte} /></p><PhotosCommentaire photos={c.photos} auteur={nom(c.auteur)} /></li>
				{/each}
			</ul>
		{/if}

		<!-- Annoncé par la zone unique de la page ; ici, seulement visible. -->
		{#if retour?.succes}<p class="succes">{retour.succes}</p>{/if}
		{#if retour?.message}<p class="echec">{retour.message}</p>{/if}

	</div>
</article>

<style>
	/* Les trois réponses, à parts égales, sur une ligne à 390 px. */
	.reponses {
		width: 100%;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.reponses button {
		padding: 0 var(--espace-4);
	}
	.publication {
		position: relative;
		overflow: hidden;
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.contenu,
	.pied {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
		padding: var(--espace-16);
	}
	.pied {
		padding-top: 0;
	}
	.mosaique + .pied {
		padding-top: var(--espace-12);
	}
	p,
	ul {
		margin: 0;
	}
	.colonne {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.entete {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--espace-6) var(--espace-12);
	}
	.entete .colonne {
		flex: 1;
	}
	/* À la place du visage, la même place : l'icône du calendrier à l'encre. */
	.icone-appli {
		flex: none;
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--fond);
		color: var(--encre);
	}
	.auteur {
		font-weight: 700;
	}
	.doux {
		color: var(--doux);
		font-size: var(--texte-14);
	}
	.entete .doux,
	.tete-bravo .doux {
		font-size: var(--texte-14);
	}
	/* Le texte reste du texte : ses retours à la ligne sont gardés, rien n'est interprété. */
	.texte {
		white-space: pre-line;
		overflow-wrap: anywhere;
		font-size: var(--texte-16);
		line-height: 1.45;
	}

	/* Annonce à lire et confirmer : son bandeau le dit, sans cadre de couleur. */
	.bandeau {
		display: flex;
		align-items: center;
		gap: var(--espace-8);
		padding: var(--espace-8) var(--espace-16);
		background: var(--statut-alerte-fond);
		color: var(--statut-alerte-texte);
		font-size: var(--texte-14);
		font-weight: 700;
	}
	.lecture {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
	}
	/* La jauge double le texte, qui porte les nombres. */
	.jauge {
		flex: 1;
		height: 8px;
		border-radius: 4px;
		background: var(--fond);
		overflow: hidden;
	}
	.jauge > span {
		display: block;
		height: 100%;
		background: var(--ok);
	}
	.confirmer {
		width: 100%;
		min-height: 48px;
		border: 0;
		border-radius: var(--rayon-bouton);
		background: var(--encre);
		color: var(--surface);
		font: 600 var(--texte-16) var(--police);
		cursor: pointer;
	}
	.fait {
		font-weight: 600;
	}

	/* Au-delà de six lignes, replié (une fois la page prête) ; « Lire la suite » le déplie sur place, sans mouvement. */
	.publication-corps {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--espace-4);
	}
	.publication-texte {
		align-self: stretch;
	}
	.publication-texte.replie {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 6;
		line-clamp: 6;
		overflow: hidden;
	}
	.lire-suite {
		min-height: var(--cible);
		padding: 0;
		border: 0;
		background: none;
		color: var(--encre);
		font: 600 var(--texte-15) var(--police);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}

	/* Événement : la tuile, et à côté quand, où et qui. */
	.rdv {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
	}
	.quand-ou {
		font-size: var(--texte-16);
		font-weight: 600;
	}
	.presents {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--espace-8);
	}
	/* La ligne mène au suivi : toute la ligne se touche, le chevron au bout. */
	.vers-suivi {
		min-height: var(--cible);
		color: inherit;
		text-decoration: none;
	}
	.compte {
		flex: 1 1 12rem;
		display: flex;
		align-items: center;
		gap: var(--espace-8);
		min-width: 0;
	}
	.vers-suivi .chevron {
		flex: none;
		margin-left: auto;
		color: var(--doux);
	}
	@media (hover: hover) and (pointer: fine) {
		.vers-suivi:hover .doux {
			text-decoration: underline;
		}
	}
	.visages {
		display: flex;
	}
	.visages > :global(* + *) {
		margin-left: -8px;
	}

	/* Bravo */
	.bravo {
		background: var(--surface);
	}
	.confettis {
		position: absolute;
		left: 0;
		top: 0;
	}
	.tete-bravo {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
	}
	.tete-bravo .colonne {
		flex: 1;
	}
	.bravo-titre {
		font: 700 var(--texte-24)/1.1 var(--police-titre);
		color: var(--statut-alerte-texte);
	}

	/* Réactions */
	.reactions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--espace-8);
	}
	.pilule {
		min-height: var(--cible);
		display: inline-flex;
		align-items: center;
		padding: 0 var(--espace-16);
		border: 1px solid var(--trait-doux);
		border-radius: var(--rayon-bouton);
		background: var(--surface);
		color: var(--encre);
		font: 600 var(--texte-15) var(--police);
		text-decoration: none;
		cursor: pointer;
	}
	@media (hover: hover) and (pointer: fine) {
		.pilule:hover {
			border-color: var(--encre);
		}
	}
	.bravo .pilule {
		background: color-mix(in srgb, var(--surface) 70%, transparent);
	}
	/* Les morceaux du bouton sont des éléments flexibles : l'espace avant le nombre vient de l'écart. */
	.aimer {
		gap: 0.3em;
	}
	/* L'état appuyé se lit aussi par la coche, pas seulement par la couleur. */
	.aimer[aria-pressed='true'] {
		border: 2px solid currentColor;
	}
	.aimer[aria-pressed='true']::before {
		content: '✓ ';
		content: '✓ ' / '';
	}
	.commentaires {
		list-style: none;
		padding: 0 0 0 var(--espace-12);
		border-left: 3px solid var(--trait);
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	.commentaires .texte {
		font-size: var(--texte-16);
	}
	.publication:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}

	/* Les photos en mosaïque, comme dans les applis courantes : mêmes marges et mêmes coins, de 1 à 4.
	   Une seule : entière. Deux : côte à côte. Trois : une grande à gauche, deux empilées. Quatre : deux par deux. */
	.mosaique {
		list-style: none;
		margin: 0 var(--espace-16);
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--espace-2);
		border-radius: var(--rayon-bouton);
		overflow: hidden;
	}
	.mosaique-1 {
		grid-template-columns: minmax(0, 1fr);
	}
	.mosaique-2 {
		aspect-ratio: 2 / 1;
	}
	.mosaique-3 {
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		grid-template-rows: repeat(2, minmax(0, 1fr));
		aspect-ratio: 4 / 3;
	}
	.mosaique-3 li:first-child {
		grid-row: span 2;
	}
	.mosaique-4 {
		grid-template-rows: repeat(2, minmax(0, 1fr));
		aspect-ratio: 4 / 3;
	}
	.mosaique li {
		min-width: 0;
		min-height: 0;
	}
	.mosaique a {
		display: block;
		height: 100%;
	}
	/* Dans la mosaïque, le contour de focus reste dedans (les coins arrondis le couperaient). */
	.mosaique a:focus-visible {
		outline-offset: -3px;
	}
	.mosaique img {
		display: block;
		width: 100%;
		background: var(--fond);
	}
	/* Une case carrée réservée avant le chargement (le fil ne saute pas) : la photo y tient entière, en hauteur comme en largeur. */
	.mosaique-1 img {
		aspect-ratio: 1 / 1;
		height: auto;
		object-fit: contain;
		max-height: 28rem;
	}
	.mosaique:not(.mosaique-1) img {
		height: 100%;
		object-fit: cover;
	}

	/* Le PDF joint : sa page 1 (le haut, là où est le titre), puis son nom ; plat, sur le fond de la page. */
	.carte-pdf {
		display: block;
		margin: 0 var(--espace-16);
		border-radius: var(--rayon-bouton);
		overflow: hidden;
		background: var(--fond);
		color: var(--encre);
		text-decoration: none;
	}
	.carte-pdf img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		object-position: top;
		background: var(--surface);
	}
	.carte-pdf-ligne {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
		min-height: var(--cible);
		padding: var(--espace-12);
	}
	.carte-pdf-ligne svg {
		flex: none;
	}
	.carte-pdf-texte {
		min-width: 0;
	}
	.carte-pdf-nom {
		display: block;
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.carte-pdf-details {
		display: block;
		color: var(--doux);
		font-size: var(--texte-14);
	}
	@media (hover: hover) and (pointer: fine) {
		.carte-pdf:hover .carte-pdf-nom {
			text-decoration: underline;
		}
	}

	/* Gérer, Répondre en privé : de petits boutons du style de « Commenter », sur la même ligne ; la cible reste grande. */
	.publication-gerer,
	.publication-prive {
		padding: 0 var(--espace-12);
		font-size: var(--texte-14);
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
</style>
