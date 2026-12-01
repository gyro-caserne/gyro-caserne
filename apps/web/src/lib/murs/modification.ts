// Le texte à modifier d'une publication suit la publication relue (`nouveau`), sauf si l'on a commencé à le changer (`saisi`
// différent du texte d'avant).
export const texteSuivi = (saisi: string, avant: string, nouveau: string) => (saisi === avant ? nouveau : saisi);
