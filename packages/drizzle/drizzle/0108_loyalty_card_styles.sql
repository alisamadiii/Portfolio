ALTER TABLE "hub_loyalty_settings" ADD COLUMN "card_style" text DEFAULT 'clean' NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_loyalty_settings" ADD COLUMN "cover_key" text;--> statement-breakpoint
ALTER TABLE "hub_loyalty_settings" ADD COLUMN "poster_key" text;