<script lang="ts">
	import { untrack } from 'svelte';
	import { dePlage, texteDurees } from '@gyro-caserne/socle';
	import { heure } from '#lib/murs/quand.ts';
	import { jourLong } from '#lib/planning/dates.ts';
	import Bouton from '#lib/ui/Bouton.svelte';
	import Champ from '#lib/ui/Champ.svelte';
	import Choix from '#lib/ui/Choix.svelte';
	import ChoixRadio from '#lib/ui/ChoixRadio.svelte';
	import EnTetePage from '#lib/ui/EnTetePage.svelte';
	import Vide from '#lib/ui/Vide.svelte';
	import ListeCollegues from '#lib/remplacements/ListeCollegues.svelte';
	import { phrasesChoisis } from '#lib/remplacements/textes.ts';

	let { data, form } = $props();
	// Le jour du premier début possible ; un début du lendemain (fin de nuit) le dit.
	const jour = $derived(data.debuts[0]?.debut.slice(0, 10) ?? '');
	const libelle = (d: string) => (d.slice(0, 10) === jour ? heure(d) : `${heure(d)}, ${jourLong(d)}`);
	const options = $derived(data.debuts.map((d) => ({ valeur: d.debut, libelle: libelle(d.debut) })));
	// Le premier début proposé, choisi d'office ; ensuite, celui de l'agent.
	// Revenu de « À qui ? » (Retour, Modifier) : la plage choisie est gardée.
	let debut = $state(untrack(() => (data.debuts.some((d) => d.debut === data.debut) ? data.debut : (data.debuts[0]?.debut ?? ''))));
	// Les durées du centre qui tiennent à ce début ; la plus courte d'office.
	const possibles = $derived(data.debuts.find((d) => d.debut === debut)?.durees ?? data.durees.slice(0, 1));
	let duree = $state(untrack(() => String(data.duree || data.debuts[0]?.durees[0] || data.durees[0] || 2)));
	// Une durée qui ne tient plus à ce début : on revient à la plus courte.
	$effect(() => {
		if (!possibles.includes(Number(duree))) duree = String(possibles[0] ?? data.durees[0]);
	});
	const durees = $derived(possibles.map((h) => ({ valeur: String(h), libelle: `${h} h` })));
	const plusCourte = $derived(data.durees[0] ?? 2);
	const fin = $derived(debut ? new Date(Date.parse(`${debut}:00Z`) + Number(duree) * 3_600_000).toISOString().slice(0, 16) : '');
	const recap = $derived(debut ? `Remplacement ${dePlage({ debut, fin })}${debut.slice(0, 10) === jour ? '' : `, ${jourLong(debut)}`}, ouvert à tous les disponibles.` : '');
	// L'étape « À qui ? » : la plage choisie, dite en phrase.
	const plage = $derived(data.plage ? `${dePlage(data.plage)}${data.plage.debut.slice(0, 10) === jour ? '' : `, ${jourLong(data.plage.debut)}`}` : '');
	const message = $derived(form?.message ?? data.message ?? '');
	// Les collègues cochés, suivis en direct (cases, raccourci) : le récapitulatif les dit.
	let selection = $state<number[]>(untrack(() => (data.pour && data.pour !== 'tous' ? [data.pour] : (data.choisis ?? [])).map((c) => c.id)));
	const coches = $derived((data.candidats ?? []).filter((c) => selection.includes(c.id)));
	// Retour vers la plage : le début, la durée et le mot gardés.
	const versPlage = $derived(`/remplacements/court?${new URLSearchParams({ debut: data.plage?.debut ?? '', duree: String(data.duree ?? ''), mot: data.mot ?? '' })}`);
</script>

<svelte:head>
	<title>Me faire remplacer quelques heures</title>
</svelte:head>

<div class="page">
	<EnTetePage titre="Quelques heures" phrase="{texteDurees(data.durees)} de votre astreinte du jour. Le premier collègue qui accepte vous remplace." retour={{ href: '/remplacements/demander', libelle: 'Me faire remplacer' }} />

	{#if data.etape === 'qui' && data.plage}
		<p class="erreur" class:masque={!message} role="alert">{message}</p>
		<p class="resume">
			<span>Votre plage, <strong>{plage}</strong>.</span>
			<a href={versPlage}>Modifier<span class="masque">{' la plage'}</span></a>
		</p>
		<form method="GET" class="carte" data-sveltekit-reset="false">
			<input type="hidden" name="debut" value={data.plage.debut} />
			<input type="hidden" name="duree" value={data.duree} />
			<input type="hidden" name="qui" value="1" />
			<ListeCollegues collegues={data.candidats} name="pour" choisi={data.pour === 'tous' ? 'tous' : (data.pour?.id ?? null)} choisis={data.choisis.map((c) => c.id)} multiple recherche={data.recherche} etape="qui" tous={data.candidats.length} legende="Qui prévenir ?" sur="ces heures" court bind:selection />
			{#if coches.length > 0}
				<div class="recap-choisis" aria-live="polite">
					{#each phrasesChoisis(coches, plage, true) as phrase, i (i)}<p class:fort={i === 0}>{phrase}</p>{/each}
				</div>
			{/if}
			<Champ id="mot" name="mot" libelle="Un mot pour vos collègues (facultatif)" maxlength={200} lignes={2} valeur={data.mot} />
			<div class="boutons">
				<Bouton type="submit" formmethod="post">Envoyer la demande</Bouton>
				<a class="bouton-lien" href={versPlage}>Retour</a>
			</div>
		</form>
	{:else if data.debuts.length === 0}
		<Vide titre="Aucune plage de {plusCourte} h libre aujourd’hui." texte="Quelques heures se demandent le jour de votre astreinte, au moins {plusCourte} h avant sa fin, sur des heures pas encore demandées." action={{ href: '/remplacements/demander?gardes', libelle: 'Choisir des jours' }} gyro={false} />
	{:else}
		<p class="erreur" class:masque={!message} role="alert">{message}</p>
		<form method="POST" class="carte">
			<Choix id="debut" libelle="Début" name="debut" {options} bind:valeur={debut} requis />
			<ChoixRadio id="duree" legende="Durée" name="duree" options={durees} bind:valeur={duree} />
			<p class="recap" aria-live="polite">{recap}</p>
			<Champ id="mot" name="mot" libelle="Un mot pour vos collègues (facultatif)" maxlength={200} lignes={2} valeur={data.mot ?? ''} />
			<div class="boutons">
				<Bouton type="submit">Envoyer la demande</Bouton>
				<Bouton type="submit" variante="secondaire" formmethod="get" name="etape" value="qui">Choisir à qui l’envoyer</Bouton>
			</div>
		</form>
		<p class="doux">S’il manque au remplaçant une de vos aptitudes contrôlées, votre chef de garde est prévenu et peut refuser jusqu’au début.</p>
	{/if}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		max-width: var(--largeur-lecture);
		margin-inline: auto;
	}
	p {
		margin: 0;
	}
	.carte {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		padding: var(--espace-16);
		background: var(--surface);
		border: 1px solid transparent;
		box-shadow: var(--ombre-carte);
		border-radius: var(--rayon-grand);
	}
	.recap,
	.fort {
		font-weight: 700;
	}
	.boutons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-8);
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
	.recap-choisis {
		display: flex;
		flex-direction: column;
		gap: var(--espace-6);
		padding: var(--espace-16);
		border-radius: var(--rayon-grand);
		background: var(--statut-neutre-fond);
	}
	.bouton-lien {
		min-height: var(--cible);
		display: inline-flex;
		align-items: center;
		padding: 0 var(--espace-20);
		border: 1px solid var(--trait);
		border-radius: var(--rayon-bouton);
		background: var(--surface);
		color: var(--encre);
		font-weight: 700;
		text-decoration: none;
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
