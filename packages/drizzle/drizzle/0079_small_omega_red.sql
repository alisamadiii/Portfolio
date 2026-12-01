CREATE TABLE "hub_local_rank_config" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"place_id" text NOT NULL,
	"center_lat" real NOT NULL,
	"center_lng" real NOT NULL,
	"grid_size" smallint DEFAULT 7 NOT NULL,
	"radius_miles" real DEFAULT 5 NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_local_rank_point" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"row" smallint NOT NULL,
	"col" smallint NOT NULL,
	"lat" real NOT NULL,
	"lng" real NOT NULL,
	"rank" smallint,
	"fetched" boolean DEFAULT false NOT NULL,
	"error" text,
	"top_results" jsonb
);
--> statement-breakpoint
CREATE TABLE "hub_local_rank_scan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"keyword" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"place_id" text NOT NULL,
	"center_lat" real NOT NULL,
	"center_lng" real NOT NULL,
	"grid_size" smallint NOT NULL,
	"radius_miles" real NOT NULL,
	"point_count" smallint NOT NULL,
	"avg_rank" real,
	"top3_pct" real,
	"top10_pct" real,
	"best_rank" smallint,
	"worst_rank" smallint,
	"found_count" smallint,
	"cost" real,
	"error" text,
	"started_at" timestamp,
	"finished_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_local_rank_config_project" ON "hub_local_rank_config" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_local_rank_point_scan_cell" ON "hub_local_rank_point" USING btree ("scan_id","row","col");--> statement-breakpoint
CREATE INDEX "hub_local_rank_scan_project_created_idx" ON "hub_local_rank_scan" USING btree ("project_id","created_at");