// « inline » : le téléphone l'ouvre dans sa visionneuse. Le nom simple, sans accent, pour les navigateurs qui ignorent filename*.
export function dispositionPdf(nom: string): string {
	const fichier = `${nom}.pdf`;
	const simple = fichier.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|["\\]/g, '_');
	const encode = encodeURIComponent(fichier).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
	return `inline; filename="${simple}"; filename*=UTF-8''${encode}`;
}
