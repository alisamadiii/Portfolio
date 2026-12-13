import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";

import { STAMP_ICON_SVG, onAccent, rewardInSentence, stampsPerRow } from "@workspace/trpc/lib/loyalty/shared";
import { loyaltyShare } from "@workspace/trpc/lib/loyalty/site";

import { parseProjectIdParam } from "@/lib/agency-public";

// GET: the link-preview image (1200×630 PNG) of a business's rewards sign-up
// page: its card color, logo, heading and a row of stamps in its stamp color.
// The hub page /<slug> points og:image here with ?v=<design hash>, so a new
// design gets a new URL. Published design only.

const SIZE = { width: 1200, height: 630 };

// satori reads WOFF, not WOFF2. The files sit in assets/fonts and are traced
// into the standalone build (outputFileTracingIncludes in next.config.mjs).
const font = (weight: 400 | 600 | 700) => readFile(join(process.cwd(), "assets/fonts", `inter-latin-${weight}-normal.woff`));

/** The logo as a PNG data URL (satori can't read WebP or AVIF), or null. */
async function logoData(url: string | null) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const png = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(256, 256, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

const iconData = (icon: keyof typeof STAMP_ICON_SVG, color: string) =>
  `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="${color}">${STAMP_ICON_SVG[icon].replaceAll("currentColor", color)}</svg>`
  ).toString("base64")}`;

export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const projectId = parseProjectIdParam((await params).projectId);
  const share = projectId ? await loyaltyShare(projectId) : null;
  if (!share) return new Response(null, { status: 404 });

  const { form } = share;
  const card = form.card;
  const bg = card.color;
  const fg = onAccent(bg);
  const soft = fg === "#FFFFFF" ? "rgba(255,255,255,0.72)" : "rgba(34,31,28,0.68)";
  const ring = fg === "#FFFFFF" ? "rgba(255,255,255,0.28)" : "rgba(34,31,28,0.22)";
  const [regular, semibold, bold, logo] = await Promise.all([font(400), font(600), font(700), logoData(form.logoUrl)]);

  const perRow = stampsPerRow(card.stampsRequired);
  const rows = Math.ceil(card.stampsRequired / perRow);
  // The card stays inside the right 500 px: 4 per row are bigger than 6.
  const stamp = perRow >= 6 ? 56 : perRow === 5 ? 66 : 80;
  const gap = Math.round(stamp * 0.22);
  // The picture of a card in progress, not a number about anyone.
  const filled = Math.max(1, Math.round(card.stampsRequired / 3));
  const icon = iconData(card.stampIcon, onAccent(form.accent));
  const headingSize = form.heading.length <= 20 ? 72 : form.heading.length <= 38 ? 58 : 48;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: bg, color: fg, fontFamily: "Inter", padding: "64px 72px" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 520, flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {logo ? (
              <div style={{ display: "flex", width: 84, height: 84, borderRadius: 20, background: "#FFFFFF", padding: 10 }}>
                <img src={logo} width={64} height={64} alt="" style={{ objectFit: "contain" }} />
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 84,
                  height: 84,
                  borderRadius: 20,
                  background: form.accent,
                  color: onAccent(form.accent),
                  fontSize: 44,
                  fontWeight: 700,
                }}
              >
                {(form.businessName[0] ?? "L").toUpperCase()}
              </div>
            )}
            <div style={{ display: "flex", marginLeft: 22, fontSize: 32, fontWeight: 600, maxWidth: 400, lineHeight: 1.2 }}>{form.businessName}</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: headingSize, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}>{form.heading}</div>
            <div style={{ display: "flex", marginTop: 22, fontSize: 28, lineHeight: 1.35, color: soft }}>
              {`Collect ${card.stampsRequired} stamps, get ${rewardInSentence(card.rewardText)}.`}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", fontSize: 22, fontWeight: 600, color: soft }}>
            <div style={{ width: 10, height: 10, borderRadius: 10, background: form.accent, marginRight: 12 }} />
            {share.url.replace(/^https?:\/\//, "")}
          </div>
        </div>

        {/* The stamp card */}
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              padding: 36,
              borderRadius: 32,
              border: `2px solid ${ring}`,
              background: fg === "#FFFFFF" ? "rgba(255,255,255,0.06)" : "rgba(34,31,28,0.04)",
              transform: "rotate(-3deg)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 26 }}>
              <div style={{ display: "flex", fontSize: 24, fontWeight: 600, maxWidth: 260 }}>{card.name}</div>
              <div style={{ display: "flex", fontSize: 20, fontWeight: 600, color: soft, marginLeft: 24 }}>STAMPS</div>
            </div>
            {Array.from({ length: rows }, (_, r) => (
              <div key={r} style={{ display: "flex", marginTop: r ? gap : 0 }}>
                {Array.from({ length: Math.min(perRow, card.stampsRequired - r * perRow) }, (_, c) => {
                  const on = r * perRow + c < filled;
                  return (
                    <div
                      key={c}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: stamp,
                        height: stamp,
                        borderRadius: stamp,
                        marginLeft: c ? gap : 0,
                        background: on ? form.accent : "transparent",
                        border: on ? `3px solid ${form.accent}` : `3px solid ${ring}`,
                      }}
                    >
                      {on && <img src={icon} width={Math.round(stamp * 0.5)} height={Math.round(stamp * 0.5)} alt="" />}
                    </div>
                  );
                })}
              </div>
            ))}
            <div style={{ display: "flex", flexDirection: "column", marginTop: 28 }}>
              <div style={{ display: "flex", fontSize: 18, fontWeight: 600, color: soft }}>REWARD</div>
              <div style={{ display: "flex", fontSize: 26, fontWeight: 600, marginTop: 4, maxWidth: 380 }}>{card.rewardText}</div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...SIZE,
      fonts: [
        { name: "Inter", data: regular, weight: 400, style: "normal" },
        { name: "Inter", data: semibold, weight: 600, style: "normal" },
        { name: "Inter", data: bold, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
    }
  );
}
