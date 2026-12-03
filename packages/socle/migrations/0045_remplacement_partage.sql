ALTER TABLE `avis_remplacement` ADD `periodes` text;--> statement-breakpoint
ALTER TABLE `demande_remplacement` ADD `origine_id` integer REFERENCES demande_remplacement(id);--> statement-breakpoint
ALTER TABLE `demande_remplacement` ADD `periodes_demandees` text;--> statement-breakpoint
CREATE INDEX `demande_remplacement_origine` ON `demande_remplacement` (`origine_id`);