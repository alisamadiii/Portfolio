CREATE TABLE "hub_notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"project_id" uuid,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"image_url" text,
	"href" text,
	"data" jsonb,
	"dedupe_key" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hub_notification" ADD CONSTRAINT "hub_notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hub_notification" ADD CONSTRAINT "hub_notification_project_id_hub_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."hub_project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hub_notification_user_created_idx" ON "hub_notification" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "hub_notification_user_unread_idx" ON "hub_notification" USING btree ("user_id") WHERE "hub_notification"."read_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_notification_user_dedupe" ON "hub_notification" USING btree ("user_id","dedupe_key");