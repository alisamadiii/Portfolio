import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import satori from "satori";
import sharp from "sharp";

// Share images (Open Graph, 1200x630): a satori tree -> SVG -> PNG. Used by scripts/og.ts, which writes every
// card into public/og/, and by the on-demand showcase route for previews added after the last run.

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

export type Node = { type: string; props: Record<string, unknown> };
type Child = Node | string | number | false | null | undefined | Child[];

/** Tiny element builder for satori (no JSX in this folder). */
export const h = (type: string, props: Record<string, unknown> | null, ...children: Child[]): Node => {
  const kids = children.flat(Infinity as 1).filter((c) => c !== false && c !== null && c !== undefined && c !== "") as (Node | string)[];
  return { type, props: { ...props, children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids } };
};

// satori reads TTF/OTF/WOFF, not WOFF2: the static @fontsource packages ship .woff files.
const require = createRequire(import.meta.url);
let fonts: { name: string; data: Buffer; weight: 400 | 500 | 600 | 700; style: "normal" }[] | undefined;
const loadFonts = () =>
  (fonts ??= [
    ...([400, 500, 600, 700] as const).map((weight) => ({
      name: "Geist",
      data: readFileSync(require.resolve(`@fontsource/geist/files/geist-latin-${weight}-normal.woff`)),
      weight,
      style: "normal" as const,
    })),
    { name: "Geist Mono", data: readFileSync(require.resolve("@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff")), weight: 400, style: "normal" },
  ]);

// Colors come from the site's @theme tokens in global.css, so cards never carry their own hex values.
let tokens: Record<string, string> | undefined;
export const color = (name: string) => {
  tokens ??= Object.fromEntries(
    [...readFileSync(join(process.cwd(), "src/styles/global.css"), "utf8").matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map((m) => [m[1]!, m[2]!]),
  );
  const value = tokens[name];
  if (!value) throw new Error(`og: unknown color token "${name}"`);
  return value;
};
/** Token with alpha, e.g. alpha("ink", 0.6) */
export const alpha = (name: string, a: number) => `${color(name)}${Math.round(a * 255).toString(16).padStart(2, "0")}`;

/** PNG for flat cards; JPEG for cards that are mostly a screenshot or photo (a fraction of the size). */
export const renderOg = async (tree: Node, format: "png" | "jpg" = "png"): Promise<Buffer> => {
  const svg = sharp(Buffer.from(await satori(tree as never, { width: OG_WIDTH, height: OG_HEIGHT, fonts: loadFonts() })));
  return format === "jpg" ? svg.jpeg({ quality: 86, mozjpeg: true }).toBuffer() : svg.png({ compressionLevel: 9, palette: true, quality: 95 }).toBuffer();
};

/** Any image (file bytes) cropped to w x h and inlined as a JPEG data URI for satori. */
export const imageData = async (input: Buffer | string, w: number, h: number, position: "top" | "centre" = "centre") => {
  const jpg = await sharp(input).resize(w * 2, h * 2, { fit: "cover", position }).jpeg({ quality: 82 }).toBuffer();
  return `data:image/jpeg;base64,${jpg.toString("base64")}`;
};
