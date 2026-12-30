-- Sondages à plusieurs réponses. Rien n'est retiré ni transformé : vote_sondage est reconstruite avec la réponse dans sa clé
-- (une ligne par réponse choisie), chaque vote recopié tel quel ; deux colonnes s'ajoutent aux publications (une seule réponse par
-- défaut). Comme la 0051 : sans « PRAGMA foreign_keys » (sans effet dans la transaction de D1), rowid recopié.
CREATE TABLE `__new_vote_sondage` (
	`publication_id` integer NOT NULL,
	`personne_id` integer NOT NULL,
	`reponse` integer NOT NULL,
	PRIMARY KEY(`publication_id`, `personne_id`, `reponse`),
	FOREIGN KEY (`publication_id`) REFERENCES `publication`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`personne_id`) REFERENCES `personne`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_vote_sondage`("rowid", "publication_id", "personne_id", "reponse") SELECT "rowid", "publication_id", "personne_id", "reponse" FROM `vote_sondage`;--> statement-breakpoint
DROP TABLE `vote_sondage`;--> statement-breakpoint
ALTER TABLE `__new_vote_sondage` RENAME TO `vote_sondage`;--> statement-breakpoint
ALTER TABLE `publication` ADD `sondage_plusieurs` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `publication` ADD `sondage_seul` integer;