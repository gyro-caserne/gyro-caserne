CREATE TABLE `alerte_garde` (
	`tranche` text PRIMARY KEY NOT NULL,
	`fin` text NOT NULL,
	`cree_le` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `avis_armement` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`personne_id` integer NOT NULL,
	`titre` text NOT NULL,
	`texte` text NOT NULL,
	`url` text NOT NULL,
	`cree_le` text NOT NULL,
	`lue_le` text,
	FOREIGN KEY (`personne_id`) REFERENCES `personne`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `avis_armement_personne` ON `avis_armement` (`personne_id`,`lue_le`);--> statement-breakpoint
CREATE TABLE `garde_armement` (
	`debut` text PRIMARY KEY NOT NULL,
	`fin` text NOT NULL,
	`tranche` text NOT NULL,
	`tranche_fin` text NOT NULL,
	`equipe_id` integer,
	`arme` integer NOT NULL,
	`manque` text NOT NULL,
	`candidats` text NOT NULL,
	`calcule_le` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `garde_armement_tranche` ON `garde_armement` (`tranche`);--> statement-breakpoint
CREATE TABLE `renfort_garde` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`personne_id` integer NOT NULL,
	`debut` text NOT NULL,
	`fin` text NOT NULL,
	`tranche` text NOT NULL,
	`tranche_fin` text NOT NULL,
	`equipe_id` integer,
	`etat` text NOT NULL,
	`cree_le` text NOT NULL,
	`tranchee_par` text,
	`tranchee_le` text,
	FOREIGN KEY (`personne_id`) REFERENCES `personne`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "renfort_garde_etat" CHECK("etat" IN ('propose', 'confirme', 'decline', 'retire'))
);
--> statement-breakpoint
CREATE INDEX `renfort_garde_debut` ON `renfort_garde` (`debut`);--> statement-breakpoint
CREATE INDEX `renfort_garde_personne` ON `renfort_garde` (`personne_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `renfort_garde_en_cours` ON `renfort_garde` (`personne_id`,`debut`) WHERE etat in ('propose', 'confirme');--> statement-breakpoint
CREATE INDEX `journal_action` ON `journal` (`action`,`quand`);