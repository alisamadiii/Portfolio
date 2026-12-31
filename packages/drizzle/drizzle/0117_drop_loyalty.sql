-- 2026-12-30: Loyalty (Wallet stamp cards) moved to Javably; the hub feature and
-- the iOS owner app were removed. Clear the rows that point at it, then drop it.
DELETE FROM "hub_contact_event" WHERE "type" = 'loyalty_joined';--> statement-breakpoint
DELETE FROM "hub_alert_state" WHERE "alert_id" = 'new_app:loyalty';--> statement-breakpoint
DROP TABLE IF EXISTS "hub_loyalty_code" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_loyalty_device" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_loyalty_event" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_loyalty_member" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_loyalty_message" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_loyalty_settings" CASCADE;--> statement-breakpoint
DROP INDEX IF EXISTS "idx_subscription_meta_loyalty";
