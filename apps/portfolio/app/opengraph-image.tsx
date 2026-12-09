import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { SITE_NAME } from "@/lib/site";

export const alt = `${SITE_NAME}, software developer`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const photo = await readFile(join(process.cwd(), "public/ali-samadi.jpg"));
  const src = `data:image/jpeg;base64,${photo.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "0 96px",
          background: "#0a0a0a",
          color: "#fafafa",
        }}
      >
        <img
          src={src}
          width={280}
          height={280}
          style={{
            borderRadius: 64,
            border: "2px solid rgba(255,255,255,0.15)",
            objectFit: "cover",
          }}
        />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 84, fontWeight: 700, letterSpacing: -2 }}>
            {SITE_NAME}
          </div>
          <div style={{ fontSize: 40, color: "#a3a3a3", marginTop: 8 }}>
            Software Developer
          </div>
          <div style={{ fontSize: 28, color: "#737373", marginTop: 40 }}>
            me.alisamadii.com
          </div>
        </div>
      </div>
    ),
    size
  );
}
