CREATE TABLE "hub_chat_catalog" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"feed_url" text,
	"field_map" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"listing_url" text,
	"status" text DEFAULT 'empty' NOT NULL,
	"error" text,
	"product_count" integer DEFAULT 0 NOT NULL,
	"last_synced_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"visitor_id" text NOT NULL,
	"sandbox" boolean DEFAULT false NOT NULL,
	"contact_name" text,
	"contact_phone" text,
	"contact_email" text,
	"status" text DEFAULT 'ai' NOT NULL,
	"outcome" text,
	"start_page" text,
	"model_used" text,
	"smart" boolean DEFAULT false NOT NULL,
	"invalid_tool_calls" smallint DEFAULT 0 NOT NULL,
	"skills_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lead_id" integer,
	"message_count" integer DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"human_user_id" text,
	"human_name" text,
	"human_since" timestamp,
	"needs_reply_at" timestamp,
	"notified_at" timestamp,
	"last_message_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_faq" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_knowledge_chunk" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"url" text,
	"text" text NOT NULL,
	"tokens" integer DEFAULT 0 NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_knowledge_source" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"type" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	"role" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"parts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tool_name" text,
	"tool_input" jsonb,
	"tool_output" jsonb,
	"author_user_id" text,
	"author_name" text,
	"model" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_read_tokens" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_product" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"catalog_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"price_cents" integer,
	"currency" text DEFAULT 'USD' NOT NULL,
	"image_url" text,
	"url" text,
	"details" text DEFAULT '' NOT NULL,
	"attrs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"search" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_seen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"host" text NOT NULL,
	"path" text NOT NULL,
	"last_seen_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"site_key" text NOT NULL,
	"accent" text DEFAULT '#2563EB' NOT NULL,
	"theme" text DEFAULT 'auto' NOT NULL,
	"position" text DEFAULT 'right' NOT NULL,
	"launcher_style" text DEFAULT 'round' NOT NULL,
	"launcher_label" text DEFAULT 'Questions? Ask us' NOT NULL,
	"assistant_name" text DEFAULT '' NOT NULL,
	"logo_key" text,
	"welcome" text DEFAULT '' NOT NULL,
	"suggestions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"auto_open_after_sec" integer,
	"ask_contact_first" boolean DEFAULT false NOT NULL,
	"sound" boolean DEFAULT true NOT NULL,
	"powered_by" boolean DEFAULT true NOT NULL,
	"draft" jsonb,
	"published_at" timestamp,
	"tone" text DEFAULT 'friendly' NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"languages" text DEFAULT 'auto' NOT NULL,
	"model_mode" text DEFAULT 'auto' NOT NULL,
	"booking_url" text,
	"allowed_domains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"daily_token_budget" integer DEFAULT 2000000 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_skill" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"type" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"script" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_chat_unanswered" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"conversation_id" uuid,
	"question" text NOT NULL,
	"resolved_faq_id" uuid,
	"dismissed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_chat_catalog_project_provider" ON "hub_chat_catalog" USING btree ("project_id","provider");--> statement-breakpoint
CREATE INDEX "hub_chat_conversation_project_last_idx" ON "hub_chat_conversation" USING btree ("project_id","sandbox","last_message_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "hub_chat_conversation_visitor_idx" ON "hub_chat_conversation" USING btree ("project_id","visitor_id");--> statement-breakpoint
CREATE INDEX "hub_chat_faq_project_idx" ON "hub_chat_faq" USING btree ("project_id","sort");--> statement-breakpoint
CREATE INDEX "hub_chat_knowledge_chunk_source_idx" ON "hub_chat_knowledge_chunk" USING btree ("source_id","sort");--> statement-breakpoint
CREATE INDEX "hub_chat_knowledge_chunk_project_idx" ON "hub_chat_knowledge_chunk" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "hub_chat_knowledge_source_project_idx" ON "hub_chat_knowledge_source" USING btree ("project_id","type");--> statement-breakpoint
CREATE INDEX "hub_chat_message_conversation_idx" ON "hub_chat_message" USING btree ("conversation_id","seq");--> statement-breakpoint
CREATE INDEX "hub_chat_message_project_created_idx" ON "hub_chat_message" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_chat_product_catalog_external" ON "hub_chat_product" USING btree ("catalog_id","external_id");--> statement-breakpoint
CREATE INDEX "hub_chat_product_project_idx" ON "hub_chat_product" USING btree ("project_id","available");--> statement-breakpoint
CREATE INDEX "hub_chat_product_search_idx" ON "hub_chat_product" USING gin (to_tsvector('simple', "search"));--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_chat_seen_project_host_path" ON "hub_chat_seen" USING btree ("project_id","host","path");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_chat_settings_project" ON "hub_chat_settings" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_chat_settings_site_key" ON "hub_chat_settings" USING btree ("site_key");--> statement-breakpoint
CREATE INDEX "hub_chat_skill_project_idx" ON "hub_chat_skill" USING btree ("project_id","sort");--> statement-breakpoint
CREATE INDEX "hub_chat_unanswered_project_idx" ON "hub_chat_unanswered" USING btree ("project_id","created_at" DESC NULLS LAST);