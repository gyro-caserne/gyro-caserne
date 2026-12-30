<script module lang="ts">
	import type { Mur } from '@gyro-caserne/socle';

	export type MurPropose = Pick<Mur, 'cle' | 'nom' | 'type' | 'peutModerer'> & { audience: number; icone: string | null; couleur: string | null; numero: number | null };
</script>

<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import { clotureParDefaut } from '#lib/aujourdhui.ts';
	import { phraseAudience } from '#lib/murs/phrases.ts';
	import { lirePdfSansEchec } from '#lib/murs/apercu-pdf.ts';
	import { copieEnMemoire, trierFichiers } from '#lib/murs/fichiers.ts';
	import { reduirePhoto } from '#lib/murs/reduire-photo.ts';
	import { teinteDuMur } from '#lib/murs/teinte.ts';
	import ChampMentions from './ChampMentions.svelte';
	import ChampPhoto from './ChampPhoto.svelte';
	import Champ from './Champ.svelte';
	import ChoixRadio from './ChoixRadio.svelte';
	import Compteur from './Compteur.svelte';

	type Valeurs = { mur?: string; auNomDe?: string; type?: string; texte?: string; priseDeConnaissance?: boolean; debut?: string; lieu?: string; equipes?: string[]; question?: string; reponses?: string[]; plusieurs?: boolean; nominatif?: boolean; ouverture?: string; cloture?: string };
	let {
		murs,
		choisi,
		auNomDe = [],
		equipes,
		defauts,
		form,
		mentions = true
	}: {
		murs: MurPropose[];
		choisi: string | null;
		// Les comités dont la personne est rapporteur : elle peut publier en leur nom dans Vie du centre.
		auNomDe?: { id: number; nom: string }[];
		equipes: { id: number; nom: string; active: number }[];
		defauts: { texte: string; ouverture: string; cloture: string };
		form?: { cible?: string; message?: string; erreurs?: Record<string, string>; valeurs?: Valeurs } | null;
		// Faux pour une personne d'un profil extérieur : @ ne propose personne.
		mentions?: boolean;
	} = $props();

	const GENRES = [
		{ valeur: 'message', libelle: 'Message', sous: 'pour discuter' },
		{ valeur: 'evenement', libelle: 'Événement', sous: 'qui vient ?' },
		{ valeur: 'bravo', libelle: 'Bravo', sous: 'une réussite' },
		{ valeur: 'annonce', libelle: 'Annonce', sous: 'à lire' }
	];
	const concerne = $derived(form?.cible === 'publier');
	const valeurs = $derived<Valeurs>(concerne ? (form?.valeurs ?? {}) : {});
	const erreurs = $derived<Record<string, string>>(concerne ? (form?.erreurs ?? {}) : {});

	// Sans JavaScript, tout reste visible : chaque mur avec sa phrase, chaque genre, tous les champs.
	let js = $state(false);
	onMount(() => (js = true));

	// svelte-ignore state_referenced_locally
	let mur = $state(valeurs.mur || choisi || '');
	// svelte-ignore state_referenced_locally
	let enTantQue = $state(valeurs.auNomDe ?? '');
	// svelte-ignore state_referenced_locally
	let type = $state(valeurs.type || 'message');
	// svelte-ignore state_referenced_locally
	let debut = $state(valeurs.debut ?? '');
	// svelte-ignore state_referenced_locally
	let texte = $state(valeurs.texte ?? defauts.texte);
	// svelte-ignore state_referenced_locally
	let ouverture = $state(valeurs.ouverture ?? defauts.ouverture);
	// La clôture suit l'ouverture et le début de l'événement (un an au plus), tant qu'on ne l'a pas changée soi-même.
	// svelte-ignore state_referenced_locally
	let cloture = $state(valeurs.cloture ?? '');
	// svelte-ignore state_referenced_locally
	let clotureChoisie = $state(Boolean(valeurs.cloture));
	const dateHeure = (x: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x);
	const clotureAffichee = $derived(
		clotureChoisie ? cloture : dateHeure(ouverture) ? clotureParDefaut(ouverture, type === 'evenement' && dateHeure(debut) ? debut : undefined) : defauts.cloture
	);
	// svelte-ignore state_referenced_locally
	let nombreReponses = $state(Math.max(2, (valeurs.reponses ?? []).filter((r) => r.trim()).length));
	// Les réponses tapées, gardées quand « + Ajouter une réponse » fait paraître un champ de plus.
	// svelte-ignore state_referenced_locally
	let reponses = $state(Array.from({ length: 10 }, (_, i) => valeurs.reponses?.[i] ?? ''));

	const choix = $derived(murs.find((m) => m.cle === mur));
	const unModere = $derived(murs.some((m) => m.peutModerer));
	// Masquée, la case ne part pas avec le formulaire (par exemple après un changement de mur).
	const masquerPrise = $derived(js && (type !== 'annonce' || !choix?.peutModerer));
	const convoquables = $derived(equipes.filter((e) => e.active === 1));

	let erreurPhotos = $state('');
	let envoi = $state(false);
	// Les photos sont réduites avant l'envoi ; le PDF part à part, avec sa page 1 en aperçu et son nombre de pages (pdf.js, chargé
	// seulement ici). Un fichier illisible ou refusé arrête l'envoi avec un message.
	let champPhotos = $state<HTMLInputElement>();
	const surEnvoi: SubmitFunction = async ({ formData, cancel }) => {
		erreurPhotos = '';
		const { photos, pdf, erreur } = trierFichiers(formData.getAll('photos').filter((f): f is File => typeof f !== 'string' && f.size > 0));
		formData.delete('photos');
		envoi = true;
		try {
			if (erreur) throw new Error(erreur);
			for (const [i, f] of photos.entries()) formData.append('photos', await reduirePhoto(f), `photo-${i + 1}.jpg`);
			if (pdf) {
				const { pages, apercu } = await lirePdfSansEchec(pdf);
				formData.append('pdf', await copieEnMemoire(pdf), pdf.name);
				if (apercu) formData.append('pdfApercu', apercu, 'apercu.jpg');
				if (pages) formData.set('pdfPages', String(pages));
			}
		} catch (e) {
			const message = e instanceof Error ? e.message : 'Photo illisible';
			erreurPhotos = message.endsWith('.') ? message : `${message}.`;
			envoi = false;
			cancel();
			await tick();
			champPhotos?.focus();
			return;
		}
		// Envoyée : on part sur le mur, à la publication. Refusée : le premier champ en erreur prend le focus.
		return async ({ update, result, formElement }) => {
			await update({ reset: false });
			envoi = false;
			await tick();
			if (result.type === 'failure') formElement.querySelector<HTMLElement>('.en-erreur input, [aria-invalid="true"]')?.focus();
		};
	};
	const erreurPhoto = $derived(erreurPhotos || erreurs.photos);
</script>

<!-- Annoncé par la zone unique de la page ; ici, seulement visible. -->
{#if concerne && (form?.message || form?.erreurs)}<p class="echec">{form?.message ?? 'La publication contient des erreurs.'}</p>{/if}
<form method="POST" action="?/publier" enctype="multipart/form-data" class="formulaire" use:enhance={surEnvoi}>
	<ChoixRadio
		id="publier-mur"
		legende="Où publier ?"
		name="mur"
		bind:valeur={mur}
		requis
		disposition={js ? 'pastilles' : 'rangees'}
		erreur={erreurs.mur}
		options={murs.map((m) => {
			const t = teinteDuMur(m.type, m);
			return { valeur: m.cle, libelle: m.nom, sous: js ? undefined : `${phraseAudience(m.type, m.nom, m.audience)}.`, teinte: { fond: t.fond, encre: t.encre, trait: t.trait === 'transparent' ? 'var(--encre)' : t.trait } };
		})}
	/>
	{#if js}
		<p class="visible" aria-live="polite" hidden={!choix}>
			<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
			<span>{choix ? `${phraseAudience(choix.type, choix.nom, choix.audience)}.` : ''}</span>
		</p>
	{/if}

	{#if auNomDe.length > 0 && (!js || mur === 'vie')}
		<!-- Avec JavaScript, seulement pour Vie du centre : ailleurs, le choix ne part pas avec le formulaire. -->
		<div class="en-tant-que">
			<ChoixRadio id="publier-au-nom-de" legende="Publier en tant que" name="auNomDe" bind:valeur={enTantQue} erreur={erreurs.auNomDe} options={[{ valeur: '', libelle: 'Moi' }, ...auNomDe.map((c) => ({ valeur: String(c.id), libelle: c.nom }))]} />
			{#if !js}<p class="aide">Dans Vie du centre seulement.</p>{/if}
		</div>
	{/if}

	<ChoixRadio id="publier-type" legende="Quel genre ?" name="type" bind:valeur={type} disposition="tuiles" erreur={erreurs.type} options={GENRES} />

	{#if unModere}
		<!-- Sans JavaScript, la case reste visible avec sa mention ; avec, seulement pour une annonce sur un mur qu'on modère. -->
		<label class="case" hidden={masquerPrise}>
			<input
				type="checkbox"
				name="priseDeConnaissance"
				disabled={masquerPrise}
				value="oui"
				checked={valeurs.priseDeConnaissance}
				aria-invalid={erreurs.priseDeConnaissance ? 'true' : undefined}
				aria-describedby={erreurs.priseDeConnaissance ? 'publier-prise-erreur' : undefined}
			/>
			<span>Demander une prise de connaissance (annonce){#if !js}<span class="aide mention">réservé aux modérateurs du mur</span>{/if}</span>
		</label>
		{#if erreurs.priseDeConnaissance}<p id="publier-prise-erreur" class="erreur">{erreurs.priseDeConnaissance}</p>{/if}
	{/if}

	<div class="champ">
		<label for="publier-texte">Votre message</label>
		<ChampMentions id="publier-texte" mur={mentions ? mur : null} lignes={4} maxlength={4000} requis invalide={Boolean(erreurs.texte)} decrit={erreurs.texte ? 'publier-texte-compteur publier-texte-erreur' : 'publier-texte-compteur'} bind:valeur={texte} />
		<Compteur id="publier-texte-compteur" valeur={texte} max={4000} />
		{#if erreurs.texte}<p id="publier-texte-erreur" class="erreur">{erreurs.texte}</p>{/if}
	</div>

	<fieldset class="groupe" hidden={js && type !== 'evenement'}>
		<legend>Pour un événement</legend>
		<Champ id="publier-debut" name="debut" type="datetime-local" libelle="Date et heure" bind:valeur={debut} erreur={erreurs.debut} />
		<Champ id="publier-lieu" name="lieu" libelle="Lieu" maxlength={200} valeur={valeurs.lieu ?? ''} erreur={erreurs.lieu} />
		{#if js && choix?.type === 'equipe'}
			<p class="aide">Toute l’équipe est convoquée.</p>
		{:else if convoquables.length > 0 && murs.some((m) => m.type !== 'equipe')}
			<fieldset class="convoques" aria-describedby="publier-convoques-aide">
				<legend>Équipes convoquées</legend>
				<p id="publier-convoques-aide" class="aide">Aucune équipe cochée. Tout le mur est convoqué.{js ? '' : ' Sur un mur d’équipe, toute l’équipe est convoquée.'}</p>
				{#each convoquables as e (e.id)}
					<label class="case"><input type="checkbox" name="equipe" value={e.id} checked={valeurs.equipes?.includes(String(e.id))} /> {e.nom}</label>
				{/each}
				{#if erreurs.convoques}<p class="erreur">{erreurs.convoques}</p>{/if}
			</fieldset>
		{/if}
	</fieldset>

	<ChampPhoto
		bind:champ={champPhotos}
		id="publier-photos"
		name="photos"
		libelle="Photos ou PDF"
		aide="4 photos au plus, en JPEG ou WebP, réduites avant l’envoi. Un PDF de 1 Mo au plus."
		appel="Ajouter des photos ou un PDF"
		accept="image/jpeg,image/webp,image/*,application/pdf,.pdf"
		multiple
		erreur={erreurPhoto}
	/>

	<details class="sondage repli" open={Boolean(valeurs.question || erreurs.sondage || erreurs.ouverture || erreurs.cloture)}>
		<summary>Sondage</summary>
		<div class="contenu-sondage">
			<Champ id="publier-question" name="question" libelle="Question" maxlength={200} valeur={valeurs.question ?? ''} erreur={erreurs.sondage} />
			<div class="reponses" role="group" aria-labelledby="publier-reponses-titre">
				<span id="publier-reponses-titre" class="titre-reponses">Réponses (2 à 10)</span>
				{#if !js}<p class="aide">Laissez vides les réponses en trop.</p>{/if}
				{#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as i (i)}
					<input class="saisie" name="reponse" aria-label="Réponse {i + 1}" maxlength="100" bind:value={reponses[i]} hidden={js && i >= nombreReponses} />
				{/each}
				{#if js && nombreReponses < 10}
					<button type="button" class="ajouter" onclick={() => nombreReponses++}>+ Ajouter une réponse</button>
				{/if}
			</div>
			<label class="case"><input type="checkbox" name="plusieurs" value="oui" checked={valeurs.plusieurs} /> Plusieurs réponses possibles</label>
			<label class="case"><input type="checkbox" name="nominatif" value="oui" checked={valeurs.nominatif} /> Noms visibles par l’auteur et les modérateurs</label>
			<div class="dates">
				<div class="champ">
					<label for="publier-ouverture">Ouvre le</label>
					<input
						class="saisie"
						id="publier-ouverture"
						name="ouverture"
						type="datetime-local"
						value={ouverture}
						oninput={(e) => (ouverture = e.currentTarget.value)}
						aria-invalid={erreurs.ouverture ? 'true' : undefined}
						aria-describedby={erreurs.ouverture ? 'publier-ouverture-erreur' : undefined}
					/>
					{#if erreurs.ouverture}<p id="publier-ouverture-erreur" class="erreur">{erreurs.ouverture}</p>{/if}
				</div>
				<div class="champ">
					<label for="publier-cloture">Ferme le</label>
					<input
						class="saisie"
						id="publier-cloture"
						name="cloture"
						type="datetime-local"
						value={clotureAffichee}
						aria-invalid={erreurs.cloture ? 'true' : undefined}
						aria-describedby={erreurs.cloture ? 'publier-cloture-erreur' : undefined}
						oninput={(e) => {
							cloture = e.currentTarget.value;
							clotureChoisie = true;
						}}
					/>
					{#if erreurs.cloture}<p id="publier-cloture-erreur" class="erreur">{erreurs.cloture}</p>{/if}
				</div>
			</div>
			<p class="aide">Ouvert dès la publication par défaut. Fermé, plus personne ne vote et les résultats s’affichent pour tous. Pour un événement, il ferme au plus tard à son début.</p>
		</div>
	</details>

	<button type="submit" class="publier" disabled={envoi}>{envoi ? 'Envoi en cours' : js && choix ? `Publier dans ${choix.nom}` : 'Publier'}</button>
</form>

<style>
	p {
		margin: 0;
	}
	.formulaire {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
	}
	fieldset {
		margin: 0;
		min-width: 0;
	}
	legend {
		padding: 0 0 var(--espace-8);
		font-weight: 700;
	}
	label,
	summary {
		font-weight: 600;
	}

	/* Où publier ? */
	.visible[hidden] {
		display: none;
	}
	.visible {
		display: flex;
		align-items: center;
		gap: var(--espace-8);
		padding: var(--espace-12) var(--espace-12);
		border-radius: var(--rayon-bouton);
		background: var(--statut-neutre-fond);
		color: var(--encre);
		font-size: var(--texte-15);
	}
	.visible svg {
		flex: none;
	}

	/* Champs */
	.champ {
		display: flex;
		flex-direction: column;
		gap: var(--espace-6);
	}
	.champ > label {
		font-weight: 700;
	}
	.saisie {
		min-height: var(--cible);
		box-sizing: border-box;
		width: 100%;
		padding: 0 var(--espace-12);
		background: var(--surface);
		color: var(--encre);
		font: 400 var(--texte-16) var(--police);
	}
	[aria-invalid='true'] {
		border: 2px solid var(--accent);
	}
	.groupe {
		border: 1px solid var(--trait-doux);
		border-radius: var(--rayon-grand);
		padding: 0 var(--espace-16) var(--espace-16);
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
	}
	.groupe > legend {
		padding: 0 var(--espace-6);
	}
	.groupe[hidden] {
		display: none;
	}
	.convoques {
		border: 0;
		padding: 0;
	}

	/* Sondage */
	.sondage {
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
		background: var(--surface);
	}
	summary {
		min-height: var(--cible);
		padding: 0 var(--espace-16);
		display: flex;
		align-items: center;
		gap: var(--espace-6);
		cursor: pointer;
		list-style: none;
	}
	.contenu-sondage {
		padding: 0 var(--espace-16) var(--espace-16);
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
	}
	.reponses {
		display: flex;
		flex-direction: column;
		gap: var(--espace-6);
	}
	.titre-reponses {
		font-weight: 600;
	}
	.saisie[hidden] {
		display: none;
	}
	.ajouter {
		align-self: flex-start;
		min-height: var(--cible);
		padding: 0;
		border: 0;
		background: none;
		color: var(--statut-info-texte);
		font: 600 var(--texte-15) var(--police);
		cursor: pointer;
	}
	/* Côte à côte s'il y a la place, l'une sous l'autre au téléphone. */
	.dates {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--espace-12);
	}
	.dates .saisie {
		padding: 0 var(--espace-8);
		font-size: var(--texte-15);
	}

	.case {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
		min-height: var(--cible);
		font-weight: 400;
	}
	.case[hidden] {
		display: none;
	}
	.mention {
		display: block;
	}
	.en-tant-que {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	.aide {
		color: var(--doux);
		font-size: var(--texte-14);
	}
	.erreur {
		color: var(--accent);
		font-weight: 600;
		font-size: var(--texte-15);
	}
	.echec {
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-petit);
		border: 2px solid var(--accent);
		font-weight: 600;
	}
	.publier {
		min-height: 52px;
		border-radius: var(--rayon-bouton);
		border: 1px solid transparent;
		background: var(--rouge);
		color: var(--sur-rouge);
		font: 700 var(--texte-16) var(--police);
		cursor: pointer;
	}
	@media (hover: hover) and (pointer: fine) {
		.publier:hover {
			background: var(--rouge-survol);
		}
	}
	.publier:disabled {
		opacity: 0.6;
	}
</style>
