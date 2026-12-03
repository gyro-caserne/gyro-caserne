<script lang="ts">
	// Une plage d'heures à choisir sur une barre : deux poignées qu'on fait glisser (doigt, souris) ou qu'on règle au clavier.
	// Chaque poignée est un curseur ARIA : flèches au pas (Maj : à la minute), Page haut et bas à l'heure, Début et Fin aux bornes.
	// Les heures sont des moments « AAAA-MM-JJTHH:MM » ; la barre va de `min` à `max`. `texte` dit une heure (« 23 h »).
	let {
		min,
		max,
		debut = $bindable(),
		fin = $bindable(),
		pas = 15,
		texte,
		libelle
	}: { min: string; max: string; debut: string; fin: string; pas?: number; texte: (moment: string) => string; libelle: string } = $props();

	const ms = (m: string) => Date.parse(`${m}:00Z`);
	const minutes = (m: string) => Math.round((ms(m) - ms(min)) / 60_000);
	const moment = (n: number) => new Date(ms(min) + n * 60_000).toISOString().slice(0, 16);
	const total = $derived(Math.max(1, minutes(max)));
	const position = (m: string) => `${(Math.min(Math.max(minutes(m), 0), total) / total) * 100}%`;

	let barre: HTMLDivElement | undefined = $state();
	let tenue: 'debut' | 'fin' | null = $state(null);

	// Une poignée ne passe jamais l'autre : une minute au moins entre elles.
	function poser(quelle: 'debut' | 'fin', n: number) {
		if (quelle === 'debut') debut = moment(Math.min(Math.max(n, 0), minutes(fin) - 1));
		else fin = moment(Math.max(Math.min(n, total), minutes(debut) + 1));
	}
	const auPas = (n: number) => Math.round(n / pas) * pas;
	const sousLeDoigt = (e: PointerEvent) => {
		const r = barre!.getBoundingClientRect();
		return auPas(((e.clientX - r.left) / r.width) * total);
	};

	function saisir(quelle: 'debut' | 'fin', e: PointerEvent) {
		tenue = quelle;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		(e.currentTarget as HTMLElement).focus();
		e.preventDefault();
	}
	function glisser(e: PointerEvent) {
		if (tenue) poser(tenue, sousLeDoigt(e));
	}
	// Un appui sur la barre amène la poignée la plus proche.
	function toucherBarre(e: PointerEvent) {
		if (e.target !== barre) return;
		const n = sousLeDoigt(e);
		const quelle = Math.abs(n - minutes(debut)) <= Math.abs(n - minutes(fin)) ? 'debut' : 'fin';
		poser(quelle, n);
		// La poignée amenée suit ensuite le doigt, sans le relâcher.
		tenue = quelle;
		barre!.setPointerCapture(e.pointerId);
	}
	function clavier(quelle: 'debut' | 'fin', e: KeyboardEvent) {
		const n = minutes(quelle === 'debut' ? debut : fin);
		const pasCourant = e.shiftKey ? 1 : pas;
		const vers: Record<string, number> = { ArrowLeft: n - pasCourant, ArrowDown: n - pasCourant, ArrowRight: n + pasCourant, ArrowUp: n + pasCourant, PageDown: n - 60, PageUp: n + 60, Home: 0, End: total };
		if (!(e.key in vers)) return;
		e.preventDefault();
		poser(quelle, vers[e.key]!);
	}
</script>

<div class="plage" role="group" aria-label={libelle}>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="barre" bind:this={barre} onpointerdown={toucherBarre} onpointermove={glisser} onpointerup={() => (tenue = null)} onpointercancel={() => (tenue = null)}>
		<div class="choisie" style:left={position(debut)} style:right={`calc(100% - ${position(fin)})`}></div>
		{#each [['debut', debut, 'Début'], ['fin', fin, 'Fin']] as const as [quelle, valeur, nom] (quelle)}
			<div
				class="poignee"
				class:tenue={tenue === quelle}
				style:left={position(valeur)}
				role="slider"
				tabindex="0"
				aria-label={nom}
				aria-valuemin={quelle === 'debut' ? 0 : minutes(debut) + 1}
				aria-valuemax={quelle === 'debut' ? minutes(fin) - 1 : total}
				aria-valuenow={minutes(valeur)}
				aria-valuetext={texte(valeur)}
				onpointerdown={(e) => saisir(quelle, e)}
				onkeydown={(e) => clavier(quelle, e)}
			>
				<span class="trait" aria-hidden="true"></span>
			</div>
		{/each}
	</div>
	<div class="bornes" aria-hidden="true"><span>{texte(min)}</span><span>{texte(max)}</span></div>
</div>

<style>
	.plage {
		display: flex;
		flex-direction: column;
		gap: var(--espace-4);
		/* Les poignées débordent de moitié aux deux bouts. */
		padding-inline: calc(var(--cible) / 2);
	}
	.barre {
		position: relative;
		height: var(--cible);
		border-radius: var(--rayon-petit);
		background: var(--segment-fond);
		touch-action: none;
		cursor: pointer;
	}
	.choisie {
		position: absolute;
		top: 0;
		bottom: 0;
		background: var(--statut-info-fond);
		border-block: 2px solid var(--focus);
		pointer-events: none;
	}
	/* La cible fait 44 px ; le trait visible, une barre d'encre. */
	.poignee {
		position: absolute;
		top: 0;
		width: var(--cible);
		height: var(--cible);
		margin-left: calc(var(--cible) / -2);
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: grab;
		touch-action: none;
	}
	.poignee.tenue {
		cursor: grabbing;
	}
	.trait {
		width: var(--espace-8);
		height: calc(var(--cible) - var(--espace-8));
		border-radius: var(--rayon-petit);
		background: var(--encre);
		border: 2px solid var(--surface);
	}
	.poignee:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
		border-radius: var(--rayon-petit);
	}
	.bornes {
		display: flex;
		justify-content: space-between;
		color: var(--doux);
		font-size: var(--texte-14);
		margin-inline: calc(var(--cible) / -2);
	}
	@media (forced-colors: active) {
		.choisie {
			background: Highlight;
		}
		.trait {
			background: CanvasText;
		}
	}
</style>
