ALTER TABLE "hub_chat_settings" DROP COLUMN "powered_by";--> statement-breakpoint
ALTER TABLE "hub_loyalty_settings" DROP COLUMN "powered_by";--> statement-breakpoint
UPDATE "hub_chat_settings" SET "draft" = "draft" - 'poweredBy' WHERE "draft" ? 'poweredBy';
--> statement-breakpoint
UPDATE "hub_loyalty_settings" SET "draft" = "draft" - 'poweredBy' WHERE "draft" ? 'poweredBy';
