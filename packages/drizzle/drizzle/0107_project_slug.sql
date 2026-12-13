CREATE TABLE "hub_project_slug_history" (
	"slug" text PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hub_project" ADD COLUMN "slug" text;--> statement-breakpoint
-- Backfill: the display name (else the repo, else the website host) lowercased
-- with dashes, like projectSlug() in packages/trpc/src/lib/project-slug-shared.ts.
-- Hub routes (RESERVED_SLUGS) and duplicates get -2, -3. Hidden rows (unfinished
-- or failed imports) get project-<id> so they never hold a real name.
DO $$
DECLARE
  r record;
  base text;
  cand text;
  n int;
  reserved text[] := ARRAY['account','actions','agency','analytics','api','client-websites','create','domain','e','google-ads','guide','inbox','inspirations','integrations','javably','l','local-rank','loyalty','mcp','mcp-servers','onboarding','orders','p','partner','resend','reset-password','s','seo','settings','shopify','sign-in','sign-up','site-monitor','sites','source-code','success','website','wix','ai-chat','apps','billing','business-info','doordash','google','google-reviews','grubhub','hosting','ingest','leads','login','marketing','members','origins','reports','reviews-ai','signup','speed','templates','uber-eats','updates','vercel','_next','admin','app','card','favicon-ico','help','icon','opengraph-image','robots-txt','sitemap-xml','support','twitter-image','www'];
BEGIN
  FOR r IN SELECT id, name, repo, website_url, hidden FROM hub_project ORDER BY hidden, synced_at, id LOOP
    base := coalesce(nullif(trim(r.name), ''), nullif(trim(r.repo), ''), regexp_replace(coalesce(r.website_url, ''), '^https?://(www\.)?([^/]*).*$', '\2'));
    base := replace(replace(replace(lower(base), '''', ''), U&'\2019', ''), '&', ' and ');
    base := trim(both '-' from left(trim(both '-' from regexp_replace(base, '[^a-z0-9]+', '-', 'g')), 60));
    IF r.hidden OR base = '' THEN
      base := 'project-' || left(r.id::text, 8);
    END IF;
    cand := base;
    n := 1;
    WHILE cand = ANY(reserved) OR EXISTS (SELECT 1 FROM hub_project WHERE slug = cand) LOOP
      n := n + 1;
      cand := base || '-' || n;
    END LOOP;
    UPDATE hub_project SET slug = cand WHERE id = r.id;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "hub_project" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "hub_loyalty_member" ADD COLUMN "join_session" text;--> statement-breakpoint
ALTER TABLE "hub_project_slug_history" ADD CONSTRAINT "hub_project_slug_history_project_id_hub_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."hub_project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_hub_project_slug_history_project" ON "hub_project_slug_history" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hub_project_slug" ON "hub_project" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "hub_loyalty_member_join_session_idx" ON "hub_loyalty_member" USING btree ("project_id","join_session");