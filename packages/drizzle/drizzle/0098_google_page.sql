ALTER TABLE "hub_review_ai" ALTER COLUMN "mode" SET DEFAULT 'suggest';--> statement-breakpoint
ALTER TABLE "hub_review" ADD COLUMN "source" text DEFAULT 'apify' NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_review" ADD COLUMN "review_name" text;--> statement-breakpoint
ALTER TABLE "hub_review" ADD COLUMN "updated_on_google" timestamp;--> statement-breakpoint
ALTER TABLE "hub_review" ADD COLUMN "deleted_on_google" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_review" ADD COLUMN "show_on_site" boolean;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "google_email" text;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "maps_uri" text;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "new_review_uri" text;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "website_uri" text;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "average_rating" real;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "total_review_count" integer;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "last_synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "auto_show_on_site" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "show_reply_on_site" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_review_ai" ADD COLUMN "email_on_needs_ok" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_review_ai_reply" ADD COLUMN "edited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "hub_review" SET "show_on_site" = false WHERE "hidden" = true;
--> statement-breakpoint
-- Connections made on the old Review replies page skipped "Which business is this website for?" (one was Ali Samadi Agency inside Jax Auto Lab). Clear them so each project picks its listing in Connect step 2; the first sync would otherwise replace the project's scraped reviews with another business's.
UPDATE "hub_review_ai" SET "mode" = 'suggest', "connected_user_id" = NULL, "gbp_account" = NULL, "gbp_location" = NULL, "location_title" = NULL, "enabled_at" = NULL, "last_polled_at" = NULL, "last_error" = NULL;--> statement-breakpoint
DELETE FROM "hub_review_ai_reply";
