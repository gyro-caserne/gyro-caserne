// pdf.js n'est chargé qu'au choix d'un PDF. Module introuvable (réseau coupé, appli mise à jour entre-temps) : le PDF part sans aperçu.
export const lirePdfSansEchec = (pdf: File, charger = () => import('./lire-pdf.ts')): Promise<{ pages: number | null; apercu: Blob | null }> =>
	charger()
		.then((m) => m.lirePdf(pdf))
		.catch(() => ({ pages: null, apercu: null }));
