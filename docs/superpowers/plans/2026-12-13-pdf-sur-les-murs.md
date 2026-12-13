# PDF sur les murs (plan)

Spec : [2026-12-13-pdf-sur-les-murs-design.md](../specs/2026-12-13-pdf-sur-les-murs-design.md). TDD, commit et push à chaque étape verte.

## Données

- Base des photos : table `pdf` (octets, taille, date). Migration additive `migrations-photos/0001`.
- Base principale : table `pdf_publication` (publication, PDF, aperçu, nom, pages, taille), effacée avec la publication. Migration additive. Aucune table existante touchée.

## Tâches

1. **Socle, contrôle** (`commun.ts`) : `exigerPdf` (signature `%PDF-`, taille, un seul, nom, pages, aperçu JPEG ou WebP de 200 Ko).
2. **Socle, publier** : octets du PDF puis aperçu et photos dans `PHOTOS`, puis la publication ; tout effacé si l'écriture suivante échoue.
3. **Socle, lire** : `pdf` dans `PublicationVue`, lu dans le batch existant (aucune requête de plus) ; `pdfDePublication` et `apercuPdf` réservés à qui lit le mur.
4. **Socle, effacer** : suppression, conservation de nuit, octets orphelins ; jauge qui compte les PDF.
5. **Serveur** : `lirePublication` sépare photos et PDF (Word refusé, un seul PDF, 1 Mo) ; plafond du corps de « Publier » relevé ; routes `/echanges/pdf/[id]` et `/echanges/pdf/[id]/apercu`.
6. **Banc CPU** : envoi de 4 photos (avant) puis d'un PDF de 2 Mo (après). Au-delà du budget : plafond à 1 Mo (retenu, voir la PR et la décision 0010).
7. **Navigateur** : `lire-pdf.ts` (pdf.js en import dynamique, page 1 réduite par `reduirePhoto`, nombre de pages) ; « Publier » accepte un PDF.
8. **Mur** : carte `carte-pdf` (aperçu, nom, pages, poids), lien qui ouvre le PDF.
9. **e2e** : publier un petit PDF fictif, voir la carte, l'ouvrir.
10. **Doc** : `publier-sur-un-mur.md`, fonctionnel des murs, décision 0010 complétée, `docs/technique/` (pdf.js, tables).
11. Review par un sous-agent, PR (brouillon) à jour.
