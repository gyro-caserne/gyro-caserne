CREATE TABLE `pdf` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`donnees` blob NOT NULL,
	`taille` integer NOT NULL,
	`cree_le` text NOT NULL
);
