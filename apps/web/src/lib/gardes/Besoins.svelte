<script lang="ts">
	import { enhance } from '$app/forms';
	import { dePlage, texteDesPlaces, texteTranche, type Besoin } from '@gyro-caserne/socle';
	import Bouton from '#lib/ui/Bouton.svelte';
	import ListeRangees from '#lib/ui/ListeRangees.svelte';
	import Rangee from '#lib/ui/Rangee.svelte';

	// Les gardes non armées des 7 prochains jours où l'on peut agir (décision 0052) : répondre à une demande qui la couvre,
	// venir en renfort, confirmer ou décliner un renfort (chefs), se retirer. Écran d'urgence : ni humour ni animation.
	// `retour` : le résultat d'un geste de la carte (cible « garde »).
	let { besoins, retour }: { besoins: Besoin[]; retour?: { cible?: string; succes?: string; message?: string } | null } = $props();
	const majuscule = (t: string) => `${t[0]!.toUpperCase()}${t.slice(1)}`;
	const sous = (b: Besoin) => {
		const heures = majuscule(dePlage(b));
		if (b.mien?.etat === 'confirme') return `${heures}, vous venez en renfort`;
		if (b.mien) return `${heures}, vous avez proposé de venir. En attente du chef de garde`;
		return `${heures}, il manque ${texteDesPlaces(b.manque)}`;
	};
	const garder = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const avecRetour = $derived(retour?.cible === 'garde');
</script>

{#if besoins.length > 0}
	<ListeRangees titre="Gardes à armer" compte={besoins.filter((b) => !b.arme).length}>
		{#each besoins as b (b.debut)}
			<li>
				<Rangee titre={majuscule(texteTranche(b.tranche))} sous={sous(b)} alerte={!b.arme}>
					<div class="gestes">
						{#if b.demande !== null}<div><a class="lien-secondaire" href="/remplacements/{b.demande}">Voir la demande de remplacement</a></div>{/if}
						{#if b.mien}
							<form method="POST" action="?/retirerRenfort" use:enhance={garder}>
								<input type="hidden" name="id" value={b.mien.id} />
								<Bouton type="submit" variante="secondaire">Ne plus venir</Bouton>
							</form>
						{:else if b.peutVenir && b.polyvalent}
							<!-- Le renfort polyvalent vient sans accord : il choisit ses heures. -->
							<a class="lien-secondaire" href="/remplacements/rejoindre?garde={b.tranche.debut}">Rejoindre cette garde</a>
						{:else if b.peutVenir}
							<form method="POST" action="?/peuxVenir" use:enhance={garder}>
								<input type="hidden" name="debut" value={b.debut} />
								<Bouton type="submit" variante="secondaire">Je peux venir</Bouton>
							</form>
						{/if}
						{#each b.renforts as r (r.id)}
							{#if r.etat === 'confirme'}
								<p class="renfort">{r.nom} vient en renfort.</p>
							{:else}
								<p class="renfort">{r.nom} peut venir.</p>
								<div class="choix">
									<form method="POST" action="?/confirmerRenfort" use:enhance={garder}>
										<input type="hidden" name="id" value={r.id} />
										<Bouton type="submit" variante="secondaire">Confirmer<span class="masque">{` le renfort de ${r.nom}`}</span></Bouton>
									</form>
									<form method="POST" action="?/declinerRenfort" use:enhance={garder}>
										<input type="hidden" name="id" value={r.id} />
										<Bouton type="submit" variante="secondaire">Décliner<span class="masque">{` le renfort de ${r.nom}`}</span></Bouton>
									</form>
								</div>
							{/if}
						{/each}
					</div>
				</Rangee>
			</li>
		{/each}
	</ListeRangees>
{/if}
<!-- Le retour reste quand la dernière carte disparaît (garde armée par le renfort confirmé). -->
{#if avecRetour && retour?.succes}<p class="succes" role="status">{retour.succes}</p>{/if}
{#if avecRetour && retour?.message}<p class="echec" role="alert">{retour.message}</p>{/if}

<style>
	.gestes {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--espace-8);
		margin-top: var(--espace-8);
	}
	.gestes:empty {
		display: none;
	}
	.choix {
		display: flex;
		flex-wrap: wrap;
		gap: var(--espace-8);
	}
	.renfort {
		margin: 0;
	}
	.succes {
		margin: 0;
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-petit);
		background: var(--statut-ok-fond);
		color: var(--statut-ok-texte);
		border: 1px solid var(--statut-ok-trait);
		font-weight: 600;
	}
	.echec {
		margin: 0;
		padding: var(--espace-12) var(--espace-16);
		border-radius: var(--rayon-petit);
		border: 2px solid var(--accent);
		font-weight: 600;
	}
	.masque {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
