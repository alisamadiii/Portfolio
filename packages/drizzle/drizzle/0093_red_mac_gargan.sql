ALTER TABLE "hub_chat_conversation" ADD COLUMN "ai_summary" text;--> statement-breakpoint
ALTER TABLE "hub_chat_conversation" ADD COLUMN "ai_next_step" text;--> statement-breakpoint
ALTER TABLE "hub_chat_conversation" ADD COLUMN "ai_summary_at" timestamp;