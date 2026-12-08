DROP INDEX "uq_hub_project_neon_project";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "neon_connected_user_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "neon_account_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "neon_project_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "neon_org_id";--> statement-breakpoint
-- Neon app removed (2026-12-08): drop the linked Neon accounts too.
DELETE FROM "account" WHERE "provider_id" = 'neon';