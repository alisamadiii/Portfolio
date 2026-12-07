ALTER TABLE "hub_chat_catalog" ADD COLUMN "config" jsonb;--> statement-breakpoint
ALTER TABLE "hub_chat_catalog" ADD COLUMN "instructions" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_chat_catalog" ADD COLUMN "store_host" text;--> statement-breakpoint
ALTER TABLE "hub_chat_product" ADD COLUMN "options" jsonb DEFAULT '{}'::jsonb NOT NULL;