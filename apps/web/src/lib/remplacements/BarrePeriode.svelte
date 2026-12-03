<script lang="ts">
	import { texteCreneau, texteTranche, type Partage } from '@gyro-caserne/socle';
	import { dePartie, majuscule } from './textes.ts';

	// Où en est une demande partagée, période par période : une barre (parties prises, reste à pourvoir, heures passées sans preneur)
	// et, dessous, la même chose écrite. La barre ne fait que doubler le texte : jamais la couleur seule.
	// `creneau` : une demande sur un créneau se dit par ses heures.
	let { partage, creneau = false }: { partage: Partage; creneau?: boolean } = $props();
	const titre = (d: { debut: string; fin: string }) => (creneau ? majuscule(texteCreneau(d)) : `${majuscule(texteTranche(d))}, ${dePartie(d)}`);

	type Morceau = { debut: string; fin: string; sorte: 'conclue' | 'a_valider' | 'reste' | 'close'; qui: string };
	const ms = (m: string) => Date.parse(`${m}:00Z`);
	const dans = (p: { debut: string; fin: string }, d: { debut: string; fin: string }) => p.debut < d.fin && d.debut < p.fin;

	function morceauxDe(d: { debut: string; fin: string }): Morceau[] {
		const pris: Morceau[] = [
			...partage.parties.flatMap((x) => x.periodes.filter((p) => dans(p, d)).map((p) => ({ ...p, sorte: x.etat === 'a_valider' ? ('a_valider' as const) : ('conclue' as const), qui: `${x.prenom} ${x.nom}` }))),
			...partage.reste.filter((p) => dans(p, d)).map((p) => ({ ...p, sorte: 'reste' as const, qui: 'Reste à pourvoir' }))
		].sort((a, b) => a.debut.localeCompare(b.debut));
		// Les trous : ni pris ni à pourvoir (passés, annulés).
		const tout: Morceau[] = [];
		let curseur = d.debut;
		for (const m of pris) {
			if (m.debut > curseur) tout.push({ debut: curseur, fin: m.debut, sorte: 'close', qui: 'Plus à pourvoir' });
			tout.push(m);
			curseur = m.fin > curseur ? m.fin : curseur;
		}
		if (curseur < d.fin) tout.push({ debut: curseur, fin: d.fin, sorte: 'close', qui: 'Plus à pourvoir' });
		return tout;
	}
	const largeur = (m: { debut: string; fin: string }, d: { debut: string; fin: string }) => ((ms(m.fin) - ms(m.debut)) / (ms(d.fin) - ms(d.debut))) * 100;
</script>

<div class="periodes">
	{#each partage.demandees as d (d.debut)}
		{@const morceaux = morceauxDe(d)}
		<section class="periode" aria-label={titre(d)}>
			<p class="titre">{titre(d)}</p>
			<div class="barre" aria-hidden="true">
				{#each morceaux as m (m.debut)}
					<span class="morceau {m.sorte}" style:width={`${largeur(m, d)}%`}>{#if largeur(m, d) >= 18 && m.sorte !== 'close'}<span class="nom">{m.sorte === 'reste' ? 'Reste' : m.qui.split(' ')[0]}</span>{/if}</span>
				{/each}
			</div>
			<ul role="list">
				{#each morceaux as m (m.debut)}
					<li class={m.sorte}><span class="qui">{m.qui}{m.sorte === 'a_valider' ? ', à valider' : ''}</span><span class="heures">{dePartie(m)}</span></li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<style>
	.periodes {
		display: flex;
		flex-direction: column;
		gap: var(--espace-16);
	}
	.periode {
		display: flex;
		flex-direction: column;
		gap: var(--espace-8);
	}
	p {
		margin: 0;
	}
	.titre {
		font-weight: 600;
	}
	.barre {
		display: flex;
		height: var(--espace-32);
		border-radius: var(--rayon-petit);
		overflow: hidden;
		background: var(--segment-fond);
	}
	.morceau {
		display: flex;
		align-items: center;
		min-width: 0;
		padding-inline: var(--espace-6);
		overflow: hidden;
		white-space: nowrap;
		font-size: var(--texte-14);
		font-weight: 600;
	}
	.morceau + .morceau {
		border-left: 2px solid var(--surface);
	}
	.conclue {
		background: var(--statut-ok-fond);
		color: var(--statut-ok-texte);
	}
	.a_valider {
		background: var(--statut-alerte-fond);
		color: var(--statut-alerte-texte);
	}
	.morceau.reste {
		background: var(--surface);
		color: var(--encre);
		outline: 2px solid var(--statut-info-trait);
		outline-offset: -2px;
	}
	.morceau.close {
		background: var(--segment-fond);
	}
	.nom {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: var(--espace-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: var(--espace-12);
	}
	li.reste .qui {
		font-weight: 600;
	}
	li.close {
		color: var(--doux);
	}
	.heures {
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	@media (forced-colors: active) {
		.morceau {
			border: 1px solid CanvasText;
		}
	}
</style>
