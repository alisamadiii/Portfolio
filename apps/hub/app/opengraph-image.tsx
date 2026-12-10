import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// One share card for every hub page (Next applies app/opengraph-image to all
// routes below it). Rendered at build: no request data.

export const runtime = "nodejs";
export const alt = "Client Hub";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Image paint colors, copied from app/tokens.css (satori can't read CSS vars).
const T = {
  canvas: "#f7f6f4",
  surface: "#ffffff",
  sidebar: "#fbfaf8",
  subtle: "#f4f2ef",
  line: "#e7e3de",
  divider: "#efece8",
  ink: "#221f1c",
  ink2: "#3a3531",
  dim: "#6b6560",
  faint: "#8a847e",
  coral: "#fc8464",
  coralSoft: "#feede6",
};

// satori reads WOFF, not WOFF2: the static @fontsource files ship .woff.
// Plain paths (not require.resolve): the bundler would try to pack every font.
const inter = (weight: 400 | 600 | 700) =>
  readFile(
    join(process.cwd(), "node_modules/@fontsource/inter/files", `inter-latin-${weight}-normal.woff`)
  );

const NAV = ["Home", "Website", "Inbox", "Analytics", "Google", "Settings"];

export default async function OpengraphImage() {
  const [regular, semibold, bold, icon] = await Promise.all([
    inter(400),
    inter(600),
    inter(700),
    readFile(join(process.cwd(), "app/icon.png")),
  ]);
  const logo = `data:image/png;base64,${icon.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: T.canvas,
          fontFamily: "Inter",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Left: brand + copy */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: 560,
            padding: "72px 0 64px 80px",
          }}
        >
          <img src={logo} width={88} height={88} alt="" />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 68, fontWeight: 700, color: T.ink, letterSpacing: -2, lineHeight: 1 }}>
              Client Hub
            </div>
            <div style={{ marginTop: 22, fontSize: 30, color: T.dim, lineHeight: 1.35, maxWidth: 440 }}>
              Your website, leads, analytics and loyalty cards in one place.
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", fontSize: 22, fontWeight: 600, color: T.ink2 }}>
            <div style={{ width: 10, height: 10, borderRadius: 10, background: T.coral, marginRight: 12 }} />
            app.alisamadii.com
          </div>
        </div>

        {/* Right: a product peek, drawn (not a screenshot) */}
        <div
          style={{
            position: "absolute",
            left: 620,
            top: 92,
            width: 700,
            height: 500,
            display: "flex",
            background: T.surface,
            border: `2px solid ${T.line}`,
            borderRadius: 20,
            overflow: "hidden",
            transform: "rotate(-3deg)",
          }}
        >
          {/* sidebar */}
          <div
            style={{
              width: 190,
              display: "flex",
              flexDirection: "column",
              background: T.sidebar,
              borderRight: `2px solid ${T.line}`,
              padding: "22px 14px",
            }}
          >
            <img src={logo} width={30} height={30} alt="" style={{ marginBottom: 22, marginLeft: 8 }} />
            {NAV.map((label, i) => (
              <div
                key={label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  height: 38,
                  padding: "0 12px",
                  marginBottom: 4,
                  borderRadius: 8,
                  fontSize: 17,
                  fontWeight: i === 0 ? 600 : 400,
                  color: i === 0 ? T.ink : T.ink2,
                  background: i === 0 ? T.coralSoft : "transparent",
                }}
              >
                <div
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 4,
                    marginRight: 12,
                    background: i === 0 ? T.coral : T.line,
                  }}
                />
                {label}
              </div>
            ))}
          </div>

          {/* content */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "26px 28px" }}>
            <div style={{ fontSize: 26, fontWeight: 600, color: T.ink, marginBottom: 18 }}>Home</div>

            {/* site preview */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                border: `2px solid ${T.line}`,
                borderRadius: 12,
                overflow: "hidden",
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  height: 28,
                  padding: "0 12px",
                  background: T.sidebar,
                  borderBottom: `2px solid ${T.divider}`,
                }}
              >
                {[0, 1, 2].map((d) => (
                  <div
                    key={d}
                    style={{ width: 9, height: 9, borderRadius: 9, background: T.line, marginRight: 6 }}
                  />
                ))}
              </div>
              <div style={{ display: "flex", height: 150, padding: 18, background: T.subtle }}>
                <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                  <div style={{ width: 210, height: 16, borderRadius: 8, background: T.ink2, marginBottom: 12 }} />
                  <div style={{ width: 160, height: 10, borderRadius: 5, background: T.line, marginBottom: 8 }} />
                  <div style={{ width: 180, height: 10, borderRadius: 5, background: T.line, marginBottom: 18 }} />
                  <div style={{ width: 96, height: 30, borderRadius: 7, background: T.coral }} />
                </div>
                <div style={{ width: 150, borderRadius: 10, background: T.coralSoft }} />
              </div>
            </div>

            {/* stat tiles: no invented numbers */}
            <div style={{ display: "flex" }}>
              {["Leads", "Reviews"].map((label, i) => (
                <div
                  key={label}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    border: `2px solid ${T.line}`,
                    borderRadius: 12,
                    padding: "14px 16px",
                    marginRight: i === 0 ? 14 : 0,
                  }}
                >
                  <div style={{ fontSize: 15, color: T.dim }}>{label}</div>
                  <div style={{ display: "flex", alignItems: "flex-end", marginTop: 10 }}>
                    {[22, 34, 26, 44, 38, 52].map((h, j) => (
                      <div
                        key={j}
                        style={{
                          width: 16,
                          height: h,
                          marginRight: 6,
                          borderRadius: 4,
                          background: j === 5 ? T.coral : T.line,
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Inter", data: regular, weight: 400, style: "normal" },
        { name: "Inter", data: semibold, weight: 600, style: "normal" },
        { name: "Inter", data: bold, weight: 700, style: "normal" },
      ],
    }
  );
}
