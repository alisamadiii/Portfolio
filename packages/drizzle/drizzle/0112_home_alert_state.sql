CREATE TABLE "hub_alert_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"alert_id" text NOT NULL,
	"snoozed_until" timestamp with time zone,
	"dismissed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hub_alert_state" ADD CONSTRAINT "hub_alert_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hub_alert_state" ADD CONSTRAINT "hub_alert_state_project_id_hub_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."hub_project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_alert_state_user_project_alert" ON "hub_alert_state" USING btree ("user_id","project_id","alert_id");