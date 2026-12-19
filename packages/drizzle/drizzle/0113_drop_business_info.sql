-- 2026-12-19: Business info (purpose, segments, messaging, taglines, search
-- ad, keywords) was removed from the hub. Its data lived on agency_client.
ALTER TABLE "agency_client" DROP COLUMN IF EXISTS "business_info";--> statement-breakpoint
ALTER TABLE "agency_client" DROP COLUMN IF EXISTS "ad_campaigns";
