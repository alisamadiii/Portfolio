CREATE TABLE "hub_loyalty_code" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_loyalty_device" (
	"id" serial PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"push_token" text NOT NULL,
	"serial" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_loyalty_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"type" text NOT NULL,
	"undone_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_loyalty_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"lead_id" integer,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"birthday" date,
	"stamps" integer DEFAULT 0 NOT NULL,
	"rewards_earned" integer DEFAULT 0 NOT NULL,
	"rewards_redeemed" integer DEFAULT 0 NOT NULL,
	"serial" text NOT NULL,
	"apple_auth_token" text NOT NULL,
	"last_stamp_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_loyalty_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"card_name" text DEFAULT '' NOT NULL,
	"stamps_required" integer DEFAULT 10 NOT NULL,
	"reward_text" text DEFAULT 'A free coffee' NOT NULL,
	"stamp_icon" text DEFAULT 'star' NOT NULL,
	"card_color" text DEFAULT '#221F1C' NOT NULL,
	"locations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"nearby_text" text DEFAULT '' NOT NULL,
	"accent" text DEFAULT '#FC8464' NOT NULL,
	"theme" text DEFAULT 'auto' NOT NULL,
	"logo_key" text,
	"heading" text DEFAULT '' NOT NULL,
	"subheading" text DEFAULT '' NOT NULL,
	"button_label" text DEFAULT 'Get my card' NOT NULL,
	"show_phone" boolean DEFAULT false NOT NULL,
	"show_birthday" boolean DEFAULT false NOT NULL,
	"powered_by" boolean DEFAULT true NOT NULL,
	"allowed_domains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"draft" jsonb,
	"published_at" timestamp,
	"scanner_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "hub_loyalty_code_lookup_idx" ON "hub_loyalty_code" USING btree ("project_id","email","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_loyalty_device_serial" ON "hub_loyalty_device" USING btree ("device_id","serial");--> statement-breakpoint
CREATE INDEX "hub_loyalty_device_serial_idx" ON "hub_loyalty_device" USING btree ("serial");--> statement-breakpoint
CREATE INDEX "hub_loyalty_event_member_idx" ON "hub_loyalty_event" USING btree ("member_id","created_at");--> statement-breakpoint
CREATE INDEX "hub_loyalty_event_project_idx" ON "hub_loyalty_event" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_loyalty_member_project_email" ON "hub_loyalty_member" USING btree ("project_id",lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_loyalty_member_serial" ON "hub_loyalty_member" USING btree ("serial");--> statement-breakpoint
CREATE INDEX "hub_loyalty_member_project_idx" ON "hub_loyalty_member" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_loyalty_settings_project" ON "hub_loyalty_settings" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "idx_subscription_meta_loyalty" ON "subscription" USING btree (("metadata" ->> 'loyaltyProjectId')) WHERE "subscription"."metadata" ->> 'loyaltyProjectId' is not null;