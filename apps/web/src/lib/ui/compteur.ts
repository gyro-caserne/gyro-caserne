// Le compteur d'une zone de texte limitée : rien sous 80 % de la limite, puis « 480 sur 500 ». Les lecteurs d'écran n'entendent
// que les paliers (80 %, 90 %, la limite), jamais chaque frappe.
const PALIERS = [1, 0.9, 0.8];
const nombre = (n: number) => n.toLocaleString('fr-FR');

export function compteur(longueur: number, max: number): { texte: string; annonce: string } {
	const palier = PALIERS.find((p) => longueur >= Math.ceil(p * max));
	if (palier === undefined) return { texte: '', annonce: '' };
	const texte = `${nombre(longueur)} sur ${nombre(max)}`;
	if (palier === 1) return { texte, annonce: `Limite de ${nombre(max)} caractères atteinte.` };
	return { texte, annonce: `Il reste ${nombre(max - Math.ceil(palier * max))} caractères.` };
}
