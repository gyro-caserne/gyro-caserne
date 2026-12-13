import type { AvisRemplacement } from '../listes.ts';

// Le titre de chaque avis, dans la cloche et au téléphone.
export const TITRES_AVIS: Record<AvisRemplacement, string> = {
	recue: 'Demande de remplacement',
	acceptee: 'Remplacement accepté',
	refusee: 'Remplacement refusé',
	a_valider: 'Remplacement à valider',
	validee: 'Remplacement validé',
	refus_chef: 'Remplacement refusé par le chef',
	desistement: 'Désistement',
	expiree: 'Demande expirée',
	annulee: 'Remplacement annulé',
	relance: 'Toujours sans remplaçant',
	informe: 'Remplacement conclu'
};

// Une demande au chef, sans remplaçant (décision 0058) : ses avis disent ce qu'elle est. Les autres gardent leur titre.
export const TITRES_AVIS_AU_CHEF: Partial<Record<AvisRemplacement, string>> = {
	a_valider: 'Demande au chef',
	validee: 'Demande acceptée',
	refus_chef: 'Demande refusée',
	expiree: 'Demande expirée',
	annulee: 'Demande annulée',
	informe: 'Retour de l’agent'
};
export const titreAvis = (quoi: AvisRemplacement, auChef: string | null) => (auChef !== null ? TITRES_AVIS_AU_CHEF[quoi] : undefined) ?? TITRES_AVIS[quoi];
