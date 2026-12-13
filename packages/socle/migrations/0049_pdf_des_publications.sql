CREATE TABLE `pdf_publication` (
	`publication_id` integer PRIMARY KEY NOT NULL,
	`pdf_id` integer NOT NULL,
	`apercu_id` integer,
	`nom` text NOT NULL,
	`pages` integer,
	`taille` integer NOT NULL,
	FOREIGN KEY (`publication_id`) REFERENCES `publication`(`id`) ON UPDATE no action ON DELETE cascade
);
