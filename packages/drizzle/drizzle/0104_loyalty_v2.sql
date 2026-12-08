CREATE TABLE "hub_loyalty_message" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"body" text NOT NULL,
	"sent_by" text,
	"recipients" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hub_loyalty_event" ADD COLUMN "source" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_loyalty_event" ADD COLUMN "actor_user_id" text;--> statement-breakpoint
ALTER TABLE "hub_loyalty_member" ADD COLUMN "wallet_status" text DEFAULT 'not_added' NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_loyalty_member" ADD COLUMN "source" text DEFAULT 'signup_page' NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_loyalty_settings" ADD COLUMN "latest_message" text;--> statement-breakpoint
CREATE INDEX "hub_loyalty_message_project_idx" ON "hub_loyalty_message" USING btree ("project_id","sent_at");--> statement-breakpoint
UPDATE "hub_loyalty_member" SET "wallet_status" = 'added' WHERE "serial" IN (SELECT "serial" FROM "hub_loyalty_device");
