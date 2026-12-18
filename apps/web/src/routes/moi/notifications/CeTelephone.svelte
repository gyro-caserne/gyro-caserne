<script module lang="ts">
	import type { EchecActivation, EtatPush } from '#lib/push.ts';
	// `verification` : avant que la page sache (sans JavaScript, elle le dit) ; `sans-cles` : le centre n'a pas encore ses clés.
	export type EtatTelephone = EtatPush | 'verification' | 'sans-cles' | 'en-cours' | 'desactivation-en-cours';
	// Ce que dit le message d'échec ; `autre` : une erreur imprévue à l'activation.
	export type EchecTelephone = EchecActivation | 'refuse' | 'autre' | 'desactivation';

	// Après l'appui sur un bouton : l'état et l'échec à montrer. `resultat` nul : une erreur imprévue, on revient à l'état d'avant.
	export function issue(resultat: EtatPush | EchecActivation | null, avant: EtatTelephone): { etat: EtatTelephone; echec: EchecTelephone | null } {
		if (resultat === null) return { etat: avant, echec: avant === 'actif' ? 'desactivation' : 'autre' };
		if (resultat === 'sans-reponse' || resultat === 'service' || resultat === 'serveur') return { etat: 'inactif', echec: resultat };
		return { etat: resultat, echec: resultat === 'refuse' ? 'refuse' : null };
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { pluriel } from '#lib/pluriel.ts';
	import Bouton from '#lib/ui/Bouton.svelte';
	import Pastille from '#lib/ui/Pastille.svelte';

	// Ce téléphone (cet appareil) : ce qu'on peut y faire, selon ce que le navigateur permet.
	// `attente` : la demande d'autorisation tarde ; `samsung` : Samsung Internet, appli installée ; `adresse` : celle de l'appli.
	let {
		etat,
		appareils,
		echec = null,
		attente = false,
		samsung = false,
		adresse = '',
		activer,
		desactiver
	}: { etat: EtatTelephone; appareils: number; echec?: EchecTelephone | null; attente?: boolean; samsung?: boolean; adresse?: string; activer: () => void; desactiver: () => void } = $props();
	// Sur Samsung, la demande peut rester cachée dans l'appli installée : on passe par le navigateur, qui partage l'autorisation.
	const aideSamsung = $derived(samsung && ((etat === 'en-cours' && attente) || echec === 'sans-reponse'));

	// Ce qui a manqué, et quoi faire.
	const MESSAGES: Record<EchecTelephone, string> = {
		'sans-reponse': 'Le téléphone n’a pas affiché la demande, ou elle attend encore votre réponse. Regardez la petite cloche dans la barre d’adresse, ou autorisez les notifications du navigateur dans les réglages du téléphone, puis réessayez.',
		service: 'Le service de notifications du téléphone ne répond pas. Vérifiez la connexion, l’économie de données et les restrictions de batterie du navigateur, puis réessayez.',
		serveur: 'L’appli n’a pas pu enregistrer ce téléphone. Réessayez dans un instant.',
		refuse: 'Les notifications sont refusées sur ce téléphone.',
		autre: 'L’activation n’a pas abouti. Réessayez dans un instant.',
		desactivation: 'La désactivation n’a pas abouti. Réessayez dans un instant.'
	};

	// Après un échec, le focus revient sur le bouton (« Réessayer », ou « Désactiver »), perdu pendant l'essai.
	let zone = $state<HTMLDivElement>();
	$effect(() => {
		if (echec) tick().then(() => zone?.querySelector('button')?.focus());
	});
</script>

<div class="telephone">
	{#if etat === 'verification'}
		<p class="doux">Vérification de ce téléphone…</p>
		<noscript><p>Pour activer les notifications, il faut JavaScript.</p></noscript>
	{:else if etat === 'sans-cles'}
		<p>Les notifications au téléphone ne sont pas encore en place pour ce centre. La cloche de l’appli, elle, marche déjà.</p>
	{:else if etat === 'indisponible'}
		<p>Ce navigateur ne reçoit pas les notifications. Ouvrez l’appli avec Chrome, Firefox, Edge ou Safari.</p>
	{:else if etat === 'ios-a-installer'}
		<p>Sur iPhone, ajoutez d’abord l’appli à l’écran d’accueil (Apple l’exige) :</p>
		<ol>
			<li>Dans Safari, touchez <strong>Partager</strong> (le carré avec une flèche vers le haut).</li>
			<li>Choisissez <strong>Sur l’écran d’accueil</strong>, puis <strong>Ajouter</strong>.</li>
			<li>Ouvrez Gyro Caserne depuis son icône, revenez ici et touchez <strong>Activer sur ce téléphone</strong>.</li>
		</ol>
	{:else if etat === 'refuse'}
		<p>Les notifications sont bloquées pour l’appli sur ce téléphone. Autorisez-les dans les réglages du téléphone ou du navigateur (Notifications, Gyro Caserne), puis revenez ici.</p>
		<div bind:this={zone}><Bouton variante="secondaire" onclick={activer}>Réessayer</Bouton></div>
	{:else if etat === 'actif' || etat === 'desactivation-en-cours'}
		<p class="etat"><Pastille ton="ok">Activées sur ce téléphone</Pastille></p>
		<p class="doux">Vous recevez les publications de vos murs, les commentaires sous les vôtres et vos messages.</p>
		<div bind:this={zone}><Bouton variante="secondaire" onclick={desactiver} desactive={etat === 'desactivation-en-cours'}>{etat === 'desactivation-en-cours' ? 'Désactivation en cours' : 'Désactiver sur ce téléphone'}</Bouton></div>
	{:else}
		<p>Recevez une notification pour chaque publication de vos murs, chaque commentaire sous les vôtres et chaque message.</p>
		<div bind:this={zone}><Bouton onclick={activer} desactive={etat === 'en-cours'}>{etat === 'en-cours' ? 'Activation en cours' : echec ? 'Réessayer' : 'Activer sur ce téléphone'}</Bouton></div>
	{/if}
	<p class="echec" role="alert">{echec ? (samsung && echec === 'sans-reponse' ? 'Le téléphone n’a pas affiché la demande.' : MESSAGES[echec]) : ''}</p>
	<!-- La marche à suivre, annoncée dès qu'elle paraît : pendant l'attente, ou après. -->
	<div class="aide" role="status">
		{#if etat === 'en-cours' && attente && !samsung}
			<p>La demande n’apparaît pas ? Autorisez les notifications du navigateur dans les réglages du téléphone. L’appli attend encore votre réponse.</p>
		{/if}
		{#if aideSamsung}
			<p>Sur Samsung, la demande reste parfois cachée dans l’appli installée. Pour l’autoriser :</p>
			<ol>
				<li>Ouvrez <strong>Samsung Internet</strong> (le navigateur, pas l’icône de l’appli) à l’adresse <strong class="adresse">{adresse}</strong>.</li>
				<li>Connectez-vous si besoin, allez dans Moi, Notifications, puis appuyez sur <strong>Activer sur ce téléphone</strong> et autorisez.</li>
				<li>Rouvrez l’appli depuis son icône. Elle reçoit alors les notifications.</li>
			</ol>
		{/if}
	</div>
	{#if appareils > 0}<p class="doux">Activées sur {pluriel(appareils, 'appareil')} en tout.</p>{/if}
</div>

<style>
	.telephone {
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
	}
	p,
	ol {
		margin: 0;
	}
	ol {
		padding-left: 1.4rem;
		display: flex;
		flex-direction: column;
		gap: var(--espace-6);
	}
	.doux {
		color: var(--doux);
	}
	.aide {
		display: flex;
		flex-direction: column;
		gap: var(--espace-12);
	}
	.aide:empty {
		display: none;
	}
	.adresse {
		overflow-wrap: anywhere;
	}
	.echec:empty {
		display: none;
	}
	.echec {
		color: var(--statut-danger-texte);
		font-weight: 600;
	}
</style>
