-- 2026-12-17: the hub is for the web agency only. Local Rank, Ranking and the
-- Sell apps (Uber Eats, DoorDash, Grubhub, Shopify, Wix) were removed.
DROP TABLE IF EXISTS "hub_local_rank_point" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_local_rank_scan" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_local_rank_config" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_ranking_step" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_ranking_listing" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_gbp_connection" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_uber_order" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_uber_provision" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_uber_store" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_doordash_provision" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_doordash_store" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_grubhub_order" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_grubhub_store" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "hub_shopify_store" CASCADE;--> statement-breakpoint
DROP INDEX IF EXISTS "uq_hub_project_wix_instance";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN IF EXISTS "wix_instance_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN IF EXISTS "wix_site_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN IF EXISTS "wix_connected_user_id";
