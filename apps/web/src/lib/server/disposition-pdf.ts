// « inline » : le navigateur l'affiche (sans JavaScript) ; « attachment » : il l'enregistre (« Télécharger » de la visionneuse).
// Le nom simple, sans accent, pour les navigateurs qui ignorent filename*.
export function dispositionPdf(nom: string, mode: 'inline' | 'attachment' = 'inline'): string {
	const fichier = `${nom}.pdf`;
	const simple = fichier.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|["\\]/g, '_');
	const encode = encodeURIComponent(fichier).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
	return `${mode}; filename="${simple}"; filename*=UTF-8''${encode}`;
}
