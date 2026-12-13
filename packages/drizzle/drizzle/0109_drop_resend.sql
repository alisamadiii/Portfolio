DROP INDEX "uq_hub_project_resend_account";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "resend_connected_user_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "resend_account_id";--> statement-breakpoint
-- The Email (Resend) app was removed 2026-12-13: drop its linked accounts too.
DELETE FROM "account" WHERE "provider_id" = 'resend';