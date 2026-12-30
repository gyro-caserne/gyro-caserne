-- Sondages nominatifs. Rien n'est retiré ni transformé : une colonne s'ajoute aux publications, 0 (votes anonymes) pour tous les
-- sondages déjà publiés, qui le restent.
ALTER TABLE `publication` ADD `sondage_nominatif` integer DEFAULT 0 NOT NULL;