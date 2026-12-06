CREATE TABLE "hub_contact_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"lead_id" integer NOT NULL,
	"conversation_id" uuid,
	"type" text NOT NULL,
	"actor_user_id" text,
	"actor_name" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_inbox_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"not_contacted_minutes" integer DEFAULT 120 NOT NULL,
	"flag_handoffs" boolean DEFAULT true NOT NULL,
	"email_on_needs_reply" boolean DEFAULT true NOT NULL,
	"hide_spam" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "spam_reason" text;--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "ai_summary" text;--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "ai_next_step" text;--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "ai_summary_at" timestamp;--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "last_activity_at" timestamp;--> statement-breakpoint
ALTER TABLE "agency_lead" ADD COLUMN "replied_at" timestamp;--> statement-breakpoint
CREATE INDEX "hub_contact_event_lead_idx" ON "hub_contact_event" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "hub_contact_event_project_idx" ON "hub_contact_event" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_inbox_settings_project" ON "hub_inbox_settings" USING btree ("project_id");