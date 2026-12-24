CREATE TABLE "short_link_click" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"link_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"referrer" text,
	"device" text,
	"country" text,
	"is_bot" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "recipient" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "notify" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "utm_source" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "utm_medium" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "utm_campaign" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "utm_content" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "utm_term" text;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "last_opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "last_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "short_link" ADD COLUMN "created_by" text;--> statement-breakpoint
ALTER TABLE "short_link_click" ADD CONSTRAINT "short_link_click_link_id_short_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."short_link"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_short_link_click_link_at" ON "short_link_click" USING btree ("link_id","at");--> statement-breakpoint
ALTER TABLE "short_link" ADD CONSTRAINT "short_link_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;