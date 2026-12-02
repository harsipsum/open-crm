-- Where a deal came from: its offer track, the UTM tags of the link that
-- brought it and the payment reference behind it. Additive: new nullable
-- columns and their lookups only.
ALTER TABLE `deal` ADD `track` text;--> statement-breakpoint
ALTER TABLE `deal` ADD `utm_source` text;--> statement-breakpoint
ALTER TABLE `deal` ADD `utm_medium` text;--> statement-breakpoint
ALTER TABLE `deal` ADD `utm_campaign` text;--> statement-breakpoint
ALTER TABLE `deal` ADD `utm_content` text;--> statement-breakpoint
ALTER TABLE `deal` ADD `utm_term` text;--> statement-breakpoint
ALTER TABLE `deal` ADD `payment_ref` text;--> statement-breakpoint
CREATE INDEX `deal_organization_track_idx` ON `deal` (`organization_id`,`track`);--> statement-breakpoint
CREATE INDEX `deal_organization_payment_ref_idx` ON `deal` (`organization_id`,`payment_ref`);