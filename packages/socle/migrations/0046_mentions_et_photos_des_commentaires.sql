ALTER TABLE `notification` ADD `mention` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `photo_publication` ADD `commentaire_id` integer REFERENCES commentaire(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `photo_publication_commentaire` ON `photo_publication` (`commentaire_id`);