CREATE TABLE "project_invoice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"offer_id" uuid,
	"mercury_invoice_id" text,
	"invoice_number" text NOT NULL,
	"email" text NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"due_date" date NOT NULL,
	"status" text DEFAULT 'unpaid' NOT NULL,
	"payment_page_url" text,
	"pdf_url" text,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"paid_at" timestamp,
	"checked_at" timestamp,
	CONSTRAINT "project_invoice_mercury_invoice_id_unique" UNIQUE("mercury_invoice_id")
);
--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "mercury_customer_id" text;--> statement-breakpoint
CREATE INDEX "idx_project_invoice_project" ON "project_invoice" USING btree ("project_id");