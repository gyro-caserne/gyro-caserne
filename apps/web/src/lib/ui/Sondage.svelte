<script lang="ts">
	import { pluriel } from '#lib/pluriel.ts';
	import type { PublicationVue } from '@gyro-caserne/socle';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { jourEtHeure, periodeSondage } from '#lib/murs/quand.ts';
	import Bouton from './Bouton.svelte';

	let {
		id,
		sondage,
		agir = false,
		nonConvoque = false,
		planning = false,
		garderFocus = () => {}
	}: { id: number; sondage: NonNullable<PublicationVue['sondage']>; agir?: boolean; nonConvoque?: boolean; planning?: boolean; garderFocus?: SubmitFunction } = $props();

	const s = $derived(sondage);
	const etat = $derived(s.etat === 'ferme' ? 'Fermé' : s.etat === 'avenir' && s.ouverture ? `Ouvre le ${jourEtHeure(s.ouverture)}` : 'Ouvert');
	const total = $derived(s.resultats ? s.resultats.reduce((a, b) => a + b, 0) : 0);
	// À plusieurs réponses, le pourcentage des votants (le total dépasse 100 %) ; sinon, celui des réponses.
	const base = $derived(s.plusieurs ? (s.votants ?? 0) : total);
	const pourcent = (n: number) => (base === 0 ? 0 : Math.round((n * 100) / base));
	const ouvert = $derived(s.etat === 'ouvert');
	const aVote = $derived(s.votes.length > 0);
	// La consigne d'un sondage à plusieurs réponses, lue avec le groupe de cases.
	const consigne = $derived(s.seul === null ? 'Plusieurs réponses possibles.' : `Plusieurs réponses possibles, sauf « ${s.reponses[s.seul]} », qui se choisit seul.`);

	// La réponse qui se prend seule (« Rien pour moi ») : la cocher décoche les autres, en cocher une autre la décoche.
	function exclure(e: Event) {
		const coche = e.target as HTMLInputElement;
		if (s.seul === null || !coche.checked) return;
		const cases = coche.form?.querySelectorAll<HTMLInputElement>('input[name="reponse"]') ?? [];
		for (const c of cases) if (c !== coche && (Number(coche.value) === s.seul || Number(c.value) === s.seul)) c.checked = false;
	}
</script>

{#snippet voter(changer: boolean)}
	<form method="POST" action="?/voter" use:enhance={garderFocus}>
		<input type="hidden" name="id" value={id} />
		{#if s.plusieurs}
			<p class="doux" id="consigne-{id}-{changer ? 'changer' : 'voter'}">{consigne}</p>
			<div role="group" aria-labelledby="question-{id}" aria-describedby="consigne-{id}-{changer ? 'changer' : 'voter'}{s.nominatif ? ` nominatif-${id}` : ''}" class="choix" onchange={exclure}>
				{#each s.reponses as reponse, i (i)}
					<label class="case-reponse"><input type="checkbox" name="reponse" value={i} checked={changer && s.votes.includes(i)} /> {reponse}</label>
				{/each}
			</div>
			<div class="voter"><Bouton type="submit">Voter<span class="masque">{' '}: {s.question}</span></Bouton></div>
		{:else}
			<div role="group" aria-labelledby="question-{id}" aria-describedby={s.nominatif ? `nominatif-${id}` : undefined} class="choix">
				{#each s.reponses as reponse, i (i)}
					<button type="submit" class="reponse" name="reponse" value={i} aria-pressed={changer ? s.votes.includes(i) : undefined}>{reponse}</button>
				{/each}
			</div>
		{/if}
	</form>
{/snippet}

<div class="sondage">
	<p class="tete">
		<strong id="question-{id}">{s.question}</strong>
		<span class="etat {s.etat}">{etat}</span>
	</p>
	{#if s.ouverture && s.cloture}<p class="doux">{periodeSondage(s.ouverture, s.cloture)}</p>{/if}
	<!-- Dit avant le vote : chacun sait qui verra son nom. -->
	{#if s.nominatif}<p class="doux" id="nominatif-{id}">{planning ? 'Les chefs de centre et ceux qui suivent les activités du planning voient qui a choisi quoi.' : 'L’auteur et les modérateurs voient qui a choisi quoi.'}</p>{/if}

	{#if ouvert && agir && !aVote}
		{@render voter(false)}
		{#if !s.resultats}<p class="doux">Résultats visibles après votre vote.</p>{/if}
	{:else if s.resultats}
		<ul class="resultats">
			{#each s.reponses as reponse, i (i)}
				{@const n = s.resultats[i] ?? 0}
				<li>
					<span>{reponse} : {n} voix, {pourcent(n)} %{s.votes.includes(i) ? ' (votre choix)' : ''}</span>
					<span class="barre" class:choisie={s.votes.includes(i)} aria-hidden="true"><span style="width: {pourcent(n)}%"></span></span>
				</li>
			{/each}
		</ul>
		{#if ouvert && agir}
			<details class="repli">
				<summary>Changer mon vote</summary>
				<!-- Refait à chaque vote enregistré : l'envoi vide le formulaire, et des cases inchangées ne seraient pas recochées. -->
				{#key s.votes.join(',')}{@render voter(true)}{/key}
			</details>
		{/if}
		{#if ouvert && nonConvoque}<p class="doux">Sondage réservé aux convoqués.</p>{/if}
	{:else if ouvert}
		<p class="doux">{nonConvoque ? 'Sondage réservé aux convoqués.' : 'Les résultats sont réservés à ceux qui ont voté.'}</p>
	{/if}
	{#if s.resultats}<p class="doux">{s.plusieurs ? pluriel(s.votants ?? 0, 'votant') : pluriel(total, 'réponse')}</p>{/if}
</div>

<style>
	.sondage {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
		padding: var(--espace-12);
		border-radius: var(--rayon-grand);
		background: var(--fond);
	}
	p,
	ul {
		margin: 0;
	}
	.tete {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--espace-4) var(--espace-8);
	}
	.etat {
		font-size: var(--texte-14);
		font-weight: 600;
		color: var(--statut-ok-texte);
	}
	.etat.avenir {
		color: var(--statut-info-texte);
	}
	.etat.ferme {
		color: var(--doux);
	}
	.doux {
		color: var(--doux);
		font-size: var(--texte-14);
	}
	.choix {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	.reponse {
		min-height: var(--cible);
		padding: 0 var(--espace-16);
		text-align: left;
		border: 1px solid var(--statut-neutre-trait);
		border-radius: var(--rayon-bouton);
		background: var(--surface);
		color: var(--encre);
		font: 500 var(--texte-15) var(--police);
		cursor: pointer;
	}
	@media (hover: hover) and (pointer: fine) {
		.reponse:hover {
			border-color: var(--encre);
		}
	}
	/* L'état appuyé se lit aussi par la coche, pas seulement par la couleur. */
	.reponse[aria-pressed='true'] {
		border: 2px solid var(--encre);
		font-weight: 700;
	}
	.reponse[aria-pressed='true']::before {
		content: '✓ ';
		content: '✓ ' / '';
	}
	/* Une case par réponse : toute la ligne se touche. */
	.case-reponse {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
		min-height: var(--cible);
		padding: 0 var(--espace-16);
		border: 1px solid var(--statut-neutre-trait);
		border-radius: var(--rayon-bouton);
		background: var(--surface);
		font: 500 var(--texte-15) var(--police);
		cursor: pointer;
	}
	.case-reponse:has(input:checked) {
		border: 2px solid var(--encre);
		font-weight: 700;
	}
	.voter {
		margin-top: var(--espace-8);
	}
	.resultats {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	/* La barre double le texte, qui porte les nombres. */
	.barre {
		display: block;
		height: 8px;
		margin-top: 2px;
		border-radius: 4px;
		background: var(--surface);
		border: 1px solid var(--trait);
		overflow: hidden;
	}
	.barre > span {
		display: block;
		height: 100%;
		background: var(--doux);
	}
	.barre.choisie > span {
		background: var(--ok);
	}
	summary {
		min-height: var(--cible);
		display: flex;
		align-items: center;
		font-weight: 600;
		cursor: pointer;
	}
	details form {
		padding-top: var(--espace-4);
	}
</style>
