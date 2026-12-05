ALTER TABLE "hub_project" ADD COLUMN "ga_measurement_id" text;--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "ga_connected_user_id";--> statement-breakpoint
ALTER TABLE "hub_project" DROP COLUMN "gsc_connected_user_id";