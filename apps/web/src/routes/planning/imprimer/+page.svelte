<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { replaceState } from '$app/navigation';
	import centre from '$centre';
	import { dePlage } from '@gyro-caserne/socle';
	import { encreSur } from '#lib/couleurs.ts';
	import { heure } from '#lib/murs/quand.ts';
	import { duAu, finDeSemaine, jourLong, semainesParMois } from '#lib/planning/dates.ts';
	import { appareil } from '#lib/installation.svelte.ts';
	import { convoquesImprimes, copierLien, ECHELLE, FORMATS, partagerPage, reductionImpression, voieImpression, type FormatFeuille } from '#lib/planning/impression.ts';
	import Bouton from '#lib/ui/Bouton.svelte';
	import Retour from '#lib/ui/Retour.svelte';
	import Vide from '#lib/ui/Vide.svelte';

	// L'année à afficher au centre, sur une page A4 ou A3 en paysage. Le numéro de l'équipe se lit aussi en noir et blanc.
	let { data } = $props();

	// Le format de la feuille : choisi sur place, l'adresse suit sans recharger la page (le partage depuis l'iPhone le garde).
	let format = $state<FormatFeuille>(untrack(() => data.format));
	function choisirFormat(e: MouseEvent, f: FormatFeuille) {
		e.preventDefault();
		format = f;
		const url = new URL(location.href);
		url.searchParams.set('format', f);
		replaceState(url, {});
	}

	const retour = $derived(`/planning?annee=${data.annee}&vue=annee`);
	// Une équipe archivée depuis n'a plus de numéro : un tiret, et son nom dans la légende.
	const equipe = (id: number): { id: number; numero: number | null; nom: string; couleur: string } => (data.publiee ? data.equipes.find((e) => e.id === id) : undefined) ?? { id, numero: null, nom: 'Équipe archivée', couleur: '#8a949e' };
	const mois = $derived(data.publiee ? semainesParMois(data.annee, data.semaines) : []);
	const fete = (f: { nom: string; debut: string; fin: string | null; equipeId: number }) =>
		`${f.nom}, ${jourLong(f.debut)}${f.fin ? ` ${dePlage({ debut: f.debut, fin: f.fin })}` : ''}, équipe ${equipe(f.equipeId).numero ?? 'archivée'}`;
	const manoeuvre = (m: { debut: string }) => `${jourLong(m.debut)}, ${heure(m.debut)}`;
	const sujet = (m: { theme: string; convoques: 'tous' | number[] }) => {
		const qui = convoquesImprimes(m.convoques, (id) => equipe(id).numero);
		return qui === null ? m.theme : `${m.theme}, ${qui}`;
	};
	// La légende : les équipes de l'année seulement, dans l'ordre du roulement, puis une équipe archivée s'il y en a.
	const legende = $derived.by(() => {
		if (!data.publiee) return [];
		const ids = new Set([...data.semaines.map((s) => s.equipeId), ...data.fetes.map((f) => f.equipeId)]);
		const archivee = [...ids].find((id) => equipe(id).numero === null);
		return [...data.equipes.filter((e) => ids.has(e.id)).map((e) => e.id), ...(archivee === undefined ? [] : [archivee])];
	});
	const reduction = $derived((data.publiee ? reductionImpression(data.manoeuvres.map((m) => `${manoeuvre(m)} ${sujet(m)}`), data.fetes.map(fete), format) : 1) * ECHELLE[format]);
	// La feuille, toujours en paysage.
	const feuille = $derived(`@page { size: ${format === 'a3' ? 'A3' : 'A4'} landscape; }`);

	// Au chargement, le bouton d'impression comme partout. L'appli installée sur iPhone le remplace par le partage ou la copie du lien.
	let voie = $state<'imprimer' | 'partager' | 'copier'>('imprimer');
	onMount(() => {
		const { ios, installee } = appareil();
		voie = voieImpression({ ios, installee, partage: 'share' in navigator });
	});
	// La réponse se dit aux lecteurs d'écran. Vidée d'abord, une même réponse est redite.
	let annonce = $state('');
	async function annoncer(texte: string) {
		annonce = '';
		await tick();
		annonce = texte;
	}
	async function partager() {
		if ((await partagerPage(navigator, `Planning ${data.annee}`, location.href)) === 'fait') return;
		voie = 'copier';
		await annoncer('Partage indisponible. Copiez le lien.');
	}
	async function copier() {
		const ok = (await copierLien(navigator, location.href)) === 'ok';
		await annoncer(ok ? 'Lien copié. Collez-le dans Safari.' : `Copie refusée. Recopiez ce lien dans Safari, ${location.href}`);
	}
</script>

{#snippet numero(id: number)}
	{@const e = equipe(id)}
	<span class="impression-numero" style:--equipe={e.couleur} style:--sur-equipe={encreSur(e.couleur)}>{e.numero ?? '–'}</span>
{/snippet}

<svelte:head>
	<title>Planning {data.annee} à imprimer</title>
	<!-- La taille de la feuille suit le choix : une règle @page posée ici, en texte. -->
	<svelte:element this={'style'}>{feuille}</svelte:element>
</svelte:head>

<div class="page impression" style:--reduction={reduction}>
	<div class="impression-actions">
		<Retour href={retour} libelle="Planning" />
		{#if data.publiee}
			<div class="impression-ligne">
				<div class="impression-choix">
					<span class="impression-format-titre" id="impression-format-titre">Format</span>
					<ul class="segments impression-format" role="list" aria-labelledby="impression-format-titre">
						{#each FORMATS as f (f)}
							<li><a href="?annee={data.annee}&format={f}" aria-current={format === f ? 'true' : undefined} onclick={(e) => choisirFormat(e, f)}>{f.toUpperCase()}</a></li>
						{/each}
					</ul>
				</div>
				{#if voie === 'imprimer'}
					<Bouton onclick={() => window.print()}>Imprimer ou enregistrer en PDF</Bouton>
				{:else}
					<Bouton onclick={voie === 'partager' ? partager : copier} decrit="impression-safari">{voie === 'partager' ? 'Partager la page' : 'Copier le lien'}</Bouton>
				{/if}
			</div>
			{#if voie !== 'imprimer'}
				<p class="impression-repli" id="impression-safari">Ouvrez cette page dans Safari pour l’imprimer. Safari peut vous demander de vous connecter.</p>
				<p class="impression-copie" role="status">{annonce}</p>
			{/if}
			<noscript><p class="impression-repli">Utilisez la commande Imprimer de votre navigateur.</p></noscript>
		{/if}
	</div>

	{#if !data.publiee}
		<Vide titre="Le planning {data.annee} n’est pas encore publié." texte="Il pourra s’imprimer dès sa publication par le chef de centre." gyro={false} />
	{:else}
		<header class="impression-tete">
			<div class="impression-titres">
				<h1>Planning {data.annee}</h1>
				<p class="impression-centre">{centre.nom}</p>
				<p class="impression-date">Imprimé le {jourLong(data.aujourdhui)} {data.aujourdhui.slice(0, 4)}</p>
			</div>
			<ul class="impression-legende" role="list" aria-label="Équipes">
				{#each legende as id (id)}
					<li>{@render numero(id)} {equipe(id).nom}</li>
				{/each}
			</ul>
		</header>

		<div class="impression-annee">
			{#each mois as m (m.numero)}
				<table class="impression-mois">
					<caption>{m.nom}</caption>
					<thead class="masque">
						<tr><th scope="col">Semaine</th><th scope="col">Dates</th><th scope="col">Équipe</th></tr>
					</thead>
					<tbody>
						{#each m.semaines as s (s.debut)}
							<tr class="impression-semaine" class:impression-changee={s.changee}>
								<th scope="row">S{s.numero}</th>
								<td>{duAu(s.debut, finDeSemaine(s.debut))}</td>
								<td>{@render numero(s.equipeId)}{#if s.changee}<span class="impression-mention">changée</span>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/each}
		</div>

		<div class="impression-bas">
			{#if data.fetes.length > 0}
				<section class="impression-bloc" aria-labelledby="titre-fetes">
					<h2 id="titre-fetes">Fêtes</h2>
					<ul role="list">
						{#each data.fetes as f (f.nom + f.debut)}<li>{fete(f)}</li>{/each}
					</ul>
				</section>
			{/if}
			{#if data.manoeuvres.length > 0}
				<section class="impression-bloc impression-manoeuvres" aria-labelledby="titre-manoeuvres">
					<h2 id="titre-manoeuvres">Manœuvres</h2>
					<ul role="list">
						{#each data.manoeuvres as m (m.debut)}<li><span class="impression-quand">{manoeuvre(m)}</span> {sujet(m)}</li>{/each}
					</ul>
				</section>
			{/if}
		</div>
	{/if}
</div>

<style>
	.impression {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
		max-width: var(--largeur-page);
	}
	/* Le retour, puis une ligne : le format à gauche, le bouton à droite. À l'étroit, le bouton passe dessous, à gauche. */
	.impression-actions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--espace-8);
	}
	.impression-ligne {
		align-self: stretch;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--espace-12) var(--espace-16);
	}
	.impression-choix {
		display: flex;
		align-items: center;
		gap: var(--espace-12);
	}
	.impression-format-titre {
		font-weight: 600;
	}
	.impression-tete {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--espace-8) var(--espace-24);
	}
	.impression-titres {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--espace-16);
	}
	h1 {
		margin: 0;
		font: 700 var(--texte-30) var(--police-titre);
	}
	h2 {
		margin: 0 0 var(--espace-4);
		font: 700 var(--texte-18) var(--police-titre);
	}
	.impression-repli {
		margin: 0;
		color: var(--doux);
		font-size: var(--texte-14);
	}
	.impression-format {
		width: 10rem;
	}
	/* Vide, la zone d'annonce ne prend aucune place. */
	.impression-copie {
		margin: 0;
		font-size: var(--texte-14);
		overflow-wrap: anywhere;
	}
	.impression-copie:not(:empty) {
		margin-top: var(--espace-4);
	}
	.impression-centre {
		margin: 0;
		font-weight: 600;
	}
	.impression-date {
		margin: 0;
		color: var(--doux);
		font-size: var(--texte-14);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.impression-legende {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-4) var(--espace-16);
		font-size: var(--texte-14);
	}
	.impression-legende li {
		display: flex;
		align-items: center;
		gap: var(--espace-6);
	}
	/* Le numéro sur la couleur de l'équipe : lisible en couleur comme en noir et blanc. */
	.impression-numero {
		min-width: 1.6em;
		display: inline-block;
		padding: 0 var(--espace-4);
		border: 1px solid var(--encre);
		border-radius: var(--rayon-petit);
		background: var(--equipe);
		color: var(--sur-equipe);
		font-weight: 700;
		text-align: center;
		font-variant-numeric: tabular-nums;
		print-color-adjust: exact;
		-webkit-print-color-adjust: exact;
	}
	/* Chaque mois garde sa hauteur : les lignes ne s'étirent pas pour suivre le mois voisin. */
	.impression-annee {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: var(--espace-12);
	}
	.impression-mois {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		border: 1px solid transparent;
		border-radius: var(--rayon-grand);
		background: var(--surface);
		font-size: var(--texte-14);
	}
	caption {
		padding: var(--espace-6) var(--espace-12) var(--espace-2);
		background: var(--surface);
		border-radius: var(--rayon-grand) var(--rayon-grand) 0 0;
		font: 700 var(--texte-18) var(--police-titre);
		text-align: left;
	}
	.impression-semaine th,
	.impression-semaine td {
		padding: var(--espace-2) var(--espace-6);
		border-top: 1px solid var(--trait-doux);
		text-align: left;
		white-space: nowrap;
	}
	.impression-semaine th {
		padding-left: var(--espace-12);
		color: var(--doux);
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}
	.impression-semaine td:last-child {
		width: 100%;
		text-align: right;
		padding-right: var(--espace-12);
	}
	.impression-mention {
		margin-left: var(--espace-6);
		font-style: italic;
	}
	.impression-bas {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--espace-16);
		font-size: var(--texte-14);
	}
	.impression-bloc li + li {
		margin-top: var(--espace-2);
	}
	.impression-quand {
		font-weight: 600;
	}
	@media (min-width: 640px) {
		.impression-annee {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (min-width: 1024px) {
		.impression-annee {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		.impression-bas {
			grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
		}
		.impression-manoeuvres ul {
			columns: 2;
			column-gap: var(--espace-24);
		}
	}

	/* Une page en paysage, A4 ou A3 (sa taille est posée dans l'en-tête de la page) : la page seule, sans boutons, sur fond blanc. */
	@page {
		margin: 8mm;
	}
	@media print {
		/* Beaucoup de manœuvres ou de fêtes : la page entière se réduit pour tenir sur la feuille. */
		.impression {
			zoom: var(--reduction);
			max-width: none;
			gap: var(--espace-8);
			font-size: var(--texte-12);
		}
		.impression-actions {
			display: none;
		}
		h1 {
			font-size: var(--texte-24);
		}
		.impression-annee {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: var(--espace-6) var(--espace-12);
		}
		.impression-mois {
			font-size: var(--texte-14);
		}
		.impression-bas,
		.impression-legende {
			font-size: var(--texte-12);
		}
		.impression-mois {
			break-inside: avoid;
		}
		caption {
			padding: 0 var(--espace-4);
			font-size: var(--texte-18);
		}
		.impression-semaine th,
		.impression-semaine td {
			padding: 0 var(--espace-4);
			border-top-color: var(--trait);
		}
		.impression-mois,
		.impression-bas {
			line-height: 1.35;
		}
		.impression-bas {
			grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
			gap: var(--espace-12);
		}
		.impression-manoeuvres ul {
			columns: 3;
			column-gap: var(--espace-16);
		}
		.impression-bloc li + li {
			margin-top: 0;
		}
		h2 {
			font-size: var(--texte-15);
		}
	}
</style>
