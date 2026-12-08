import sharp from "sharp";

import { onAccent } from "@workspace/trpc/lib/loyalty/shared";
import { ensureLoyaltySettings, loyaltyProject } from "@workspace/trpc/lib/loyalty/settings";

import { parseProjectIdParam } from "@/lib/agency-public";

// GET: a letter tile (PNG) for Google Wallet when the business has no logo.
// Google needs a public image URL for the pass logo.

export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const projectId = parseProjectIdParam((await params).projectId);
  if (!projectId) return new Response(null, { status: 404 });
  const project = await loyaltyProject(projectId);
  if (!project) return new Response(null, { status: 404 });
  const settings = await ensureLoyaltySettings(projectId);
  const color = settings.cardColor;
  const letter = ((project.name?.trim() || "L")[0] ?? "L").toUpperCase().replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="660"><rect width="660" height="660" rx="140" fill="${color}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="330" fill="${onAccent(color)}">${letter}</text></svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" } });
}
