import { alpha, color, h, OG_HEIGHT, OG_WIDTH, type Node } from "./render";

// Card templates for the share images. Every card: "Ali Samadi." wordmark, an eyebrow, a headline, one line
// of support copy, the page URL, and a right-side visual that differs per page (ring layout seeded from the
// page key, an icon, a photo, a big mark, a design preview).

export type Theme = { bg: string; ink: string; muted: string; accent: string; onAccent: string };
const theme = (bg: string, ink: string, muted: string, accent: string, onAccent: string): Theme => ({
  bg: color(bg), ink: color(ink), muted: color(muted), accent: color(accent), onAccent: color(onAccent),
});
export const THEMES = {
  brand: () => theme("paper", "ink", "muted", "coral", "ink"),
  sand: () => theme("cream", "ink", "muted", "coral", "ink"),
  dark: () => theme("ink", "paper", "stone", "coral", "ink"),
  pest: () => theme("pest", "pest-paper", "pest-mist", "pest-lime", "pest-ink"),
  handy: () => theme("handy-paper", "handy", "handy-muted", "handy-yellow", "handy"),
  food: () => theme("food-paper", "food", "food-muted", "food-red", "white"),
  barber: () => theme("barber", "barber-paper", "barber-muted", "barber-gold", "barber"),
};

export type PageCard = {
  key: string;
  eyebrow: string;
  title: string;
  sub?: string;
  path: string;
  theme?: Theme;
  /** 24x24 stroke icon path, shown in a tile on the right */
  icon?: string;
  /** big text mark on the right, e.g. "404" */
  mark?: string;
  /** data URI, framed on the right */
  photo?: string;
};

const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const titleSize = (t: string, wide: boolean) => (t.length <= 24 ? 80 : t.length <= 40 ? (wide ? 72 : 64) : t.length <= 60 ? (wide ? 60 : 54) : 48);

const abs = (style: Record<string, unknown>, ...children: Node[]) => h("div", { style: { position: "absolute", display: "flex", ...style } }, ...children);
const ring = (t: Theme, size: number, x: number, y: number, width: number, a = 1) =>
  abs({ left: x, top: y, width: size, height: size, borderRadius: size, border: `${width}px solid ${t.accent}`, opacity: a });
const disc = (fill: string, size: number, x: number, y: number) => abs({ left: x, top: y, width: size, height: size, borderRadius: size, backgroundColor: fill });

const icon = (d: string, size: number, stroke: string, width = 1.6) =>
  h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" },
    ...d.split(/(?=M)/).map((p) => h("path", { d: p })));

const wordmark = (t: Theme, size = 34) =>
  h("div", { style: { display: "flex", fontSize: size, fontWeight: 700, letterSpacing: -1, color: t.ink } },
    h("div", null, "Ali Samadi"), h("div", { style: { color: t.accent } }, "."));

const frame = (t: Theme, decor: Node[], body: Node[]) =>
  h("div", { style: { width: OG_WIDTH, height: OG_HEIGHT, display: "flex", position: "relative", overflow: "hidden", backgroundColor: t.bg, fontFamily: "Geist", color: t.ink } },
    ...decor,
    // content box = canvas minus the 72px/64px margins (satori adds padding to width/height)
    h("div", { style: { position: "absolute", left: 72, top: 64, width: OG_WIDTH - 144, height: OG_HEIGHT - 128, display: "flex", flexDirection: "column", justifyContent: "space-between" } }, ...body));

const urlLine = (t: Theme, path: string) =>
  h("div", { style: { display: "flex", fontFamily: "Geist Mono", fontSize: 22, color: t.muted } }, `alisamadii.com${path === "/" ? "" : path}`);

// Eight ring layouts; the page key picks one so neighbouring pages rarely share a picture.
const rings = (t: Theme, seed: number): Node[] => {
  const tint = alpha("coral", 0.14);
  switch (seed % 8) {
    case 5: return [disc(tint, 560, 760, -160), ring(t, 260, 900, 330, 46), disc(t.accent, 90, 1080, 250)];
    case 6: return [0, 1, 2].map((i) => ring(t, 300 + i * 170, 1010 - i * 85, 380 - i * 85, 28, 1 - i * 0.3));
    case 7: return [disc(t.accent, 620, 820, 300), ring(t, 260, 760, 90, 36)];
    case 0: return [ring(t, 560, 790, 230, 82)];
    case 1: return [ring(t, 700, 760, -330, 70), disc(t.accent, 46, 1060, 470)];
    case 2: return [ring(t, 520, 800, 170, 40), ring(t, 300, 910, 280, 40)];
    case 3: return [disc(tint, 720, 720, 210), ring(t, 380, 890, 300, 64)];
    default: return [disc(t.accent, 330, 980, -110), ring(t, 420, 830, 360, 52)];
  }
};

export const pageCard = (c: PageCard): Node => {
  const t = c.theme ?? THEMES.brand();
  const seed = hash(c.key);
  const side = c.photo || c.icon || c.mark;
  const textWidth = side ? 640 : 820;

  let decor: Node[];
  if (c.photo) {
    decor = [
      disc(alpha("coral", 0.16), 520, 800, 220),
      abs({ left: 770, top: 92, width: 360, height: 446, borderRadius: 24, overflow: "hidden", border: `10px solid ${color("white")}`, boxShadow: `0 24px 60px ${alpha("ink", 0.22)}`, transform: `rotate(${seed % 2 ? 3 : -3}deg)` },
        h("img", { src: c.photo, width: 340, height: 426, style: { objectFit: "cover" } })),
    ];
  } else if (c.icon) {
    decor = [
      ring(t, 460, 760, 85, 34, 0.35),
      abs({ left: 860, top: 185, width: 260, height: 260, borderRadius: 56, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }, icon(c.icon, 140, t.onAccent)),
    ];
  } else if (c.mark) {
    decor = [
      ring(t, 600, 740, 170, 60, 0.22),
      abs({ right: 64, top: 150, width: 520, height: 330, alignItems: "center", justifyContent: "flex-end", fontSize: c.mark.length <= 3 ? 230 : 170, fontWeight: 700, letterSpacing: -10, color: t.accent }, h("div", null, c.mark)),
    ];
  } else {
    decor = rings(t, seed);
  }

  return frame(t, decor, [
    wordmark(t),
    h("div", { style: { display: "flex", flexDirection: "column", width: textWidth, gap: 18 } },
      h("div", { style: { display: "flex", fontFamily: "Geist Mono", fontSize: 22, letterSpacing: 2, textTransform: "uppercase", color: t.muted } }, c.eyebrow),
      h("div", { style: { display: "flex", fontSize: titleSize(c.title, !side), fontWeight: 600, letterSpacing: -2.5, lineHeight: 1.04 } }, c.title)),
    h("div", { style: { display: "flex", flexDirection: "column", gap: 10, width: textWidth } },
      c.sub ? h("div", { style: { display: "flex", fontSize: 25, lineHeight: 1.35, color: t.ink, opacity: 0.82 } }, c.sub) : null,
      urlLine(t, c.path)),
  ]);
};

/** /partners: its own layout, a giant 20% on ink. */
export const partnersCard = (path: string): Node => {
  const t = THEMES.dark();
  return frame(t, [
    ring(t, 760, 640, -80, 2, 0.35),
    ring(t, 560, 740, 20, 2, 0.5),
    abs({ left: 640, top: 120, width: 540, height: 380, alignItems: "center", justifyContent: "center", fontSize: 250, fontWeight: 700, letterSpacing: -16, color: t.accent }, h("div", null, "20%")),
    abs({ left: 770, top: 470, height: 50, padding: "0 22px", borderRadius: 50, backgroundColor: color("white"), alignItems: "center", fontSize: 22, fontWeight: 500, color: color("ink") }, h("div", null, "of the setup fee")),
  ], [
    wordmark(t),
    h("div", { style: { display: "flex", flexDirection: "column", width: 520, gap: 20 } },
      h("div", { style: { display: "flex", alignSelf: "flex-start", height: 44, padding: "0 18px", borderRadius: 44, border: `2px solid ${alpha("paper", 0.3)}`, alignItems: "center", fontSize: 21, fontWeight: 500, color: t.ink } }, "Partner Program"),
      h("div", { style: { display: "flex", fontSize: 64, fontWeight: 600, letterSpacing: -2.5, lineHeight: 1.04 } }, "Know a business that needs a website?")),
    h("div", { style: { display: "flex", flexDirection: "column", gap: 10, width: 520 } },
      h("div", { style: { display: "flex", fontSize: 25, lineHeight: 1.35, color: t.ink, opacity: 0.82 } }, "Introduce them to us. You earn when they pay."),
      urlLine(t, path)),
  ]);
};

export type ShowcaseCardData = {
  name: string;
  meta: string;
  rating: number | null;
  reviewCount: number | null;
  path: string;
  /** data URI of preview.jpg, 1440-wide desktop screenshot cropped from the top */
  poster: string | null;
};

const STAR = "M12 2.5l2.9 6.1 6.6.7-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.7z";
// preview.jpg is already a 16:9 presentation (laptop + phone mockup), so it is shown as is, never re-framed.
export const POSTER = { w: 740, h: 416 };
const shot = (src: string, w: number, hgt: number) =>
  h("img", { src, width: w, height: hgt, style: { borderRadius: 18, objectFit: "cover", boxShadow: `0 30px 70px ${alpha("ink", 0.28)}` } });

const initialsOf = (name: string) => name.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const nameSize = (n: string) => (n.length <= 16 ? 60 : n.length <= 30 ? 50 : 42);

export const showcaseCard = (s: ShowcaseCardData): Node => {
  const t = THEMES.brand();
  const decor = s.poster
    ? [disc(alpha("coral", 0.16), 600, 720, 200), abs({ left: 500, top: 107 }, shot(s.poster, POSTER.w, POSTER.h))]
    : [ring(t, 520, 760, 160, 40, 0.3),
       abs({ left: 830, top: 160, width: 300, height: 300, borderRadius: 64, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", fontSize: 130, fontWeight: 700, letterSpacing: -6, color: t.onAccent }, h("div", null, initialsOf(s.name)))];
  const width = s.poster ? 390 : 620;
  const stars = s.rating !== null && s.reviewCount
    ? h("div", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 22, color: t.ink } },
        h("svg", { width: 24, height: 24, viewBox: "0 0 24 24", fill: t.accent }, h("path", { d: STAR })),
        h("div", { style: { display: "flex", fontWeight: 600 } }, s.rating.toFixed(1)),
        h("div", { style: { display: "flex", color: t.muted } }, `${s.reviewCount.toLocaleString("en-US")} Google reviews`))
    : null;
  return frame(t, decor, [
    wordmark(t),
    h("div", { style: { display: "flex", flexDirection: "column", width, gap: 16 } },
      h("div", { style: { display: "flex", alignSelf: "flex-start", height: 38, padding: "0 16px", borderRadius: 38, backgroundColor: color("tint"), alignItems: "center", fontSize: 18, fontWeight: 500, color: color("coral-ink") } }, "Sample preview"),
      h("div", { style: { display: "flex", fontSize: nameSize(s.name), fontWeight: 600, letterSpacing: -2, lineHeight: 1.04 } }, s.name),
      s.meta ? h("div", { style: { display: "flex", fontSize: 22, lineHeight: 1.3, color: t.muted } }, s.meta) : null,
      stars),
    h("div", { style: { display: "flex", flexDirection: "column", gap: 10, width } },
      h("div", { style: { display: "flex", fontSize: 23, color: t.ink, opacity: 0.82 } }, "A new website, designed for free."),
      h("div", { style: { display: "flex", fontFamily: "Geist Mono", fontSize: 18, color: t.muted } }, "alisamadii.com/showcase")),
  ]);
};

/** /showcase: the newest previews fanned out. */
export const INDEX_POSTER = { w: 560, h: 315 };
export const showcaseIndexCard = (posters: string[], path: string): Node => {
  const t = THEMES.sand();
  const spots = [
    { left: 570, top: 290, rot: -5 },
    { left: 640, top: 60, rot: 4 },
    { left: 600, top: 175, rot: -1 },
  ].slice(0, posters.length);
  return frame(t, [
    disc(alpha("coral", 0.18), 700, 640, 120),
    ...spots.map((s, i) => abs({ left: s.left, top: s.top, transform: `rotate(${s.rot}deg)` }, shot(posters[i]!, INDEX_POSTER.w, INDEX_POSTER.h))),
  ], [
    wordmark(t),
    h("div", { style: { display: "flex", flexDirection: "column", width: 500, gap: 18 } },
      h("div", { style: { display: "flex", fontFamily: "Geist Mono", fontSize: 22, letterSpacing: 2, textTransform: "uppercase", color: t.muted } }, "Showcase"),
      h("div", { style: { display: "flex", fontSize: 60, fontWeight: 600, letterSpacing: -2.5, lineHeight: 1.04 } }, "Free website previews for local businesses")),
    h("div", { style: { display: "flex", flexDirection: "column", gap: 10, width: 500 } },
      h("div", { style: { display: "flex", fontSize: 25, color: t.ink, opacity: 0.82 } }, "Real designs, built before the first call."),
      urlLine(t, path)),
  ]);
};

/** Journal: the cover photo fills the card, the copy sits at the bottom on a dark gradient (faces stay clear). */
export const coverCard = (c: { eyebrow: string; title: string; sub?: string; path: string; cover: string }): Node => {
  const t: Theme = { ...THEMES.dark(), ink: color("white"), muted: alpha("white", 0.75) };
  return frame(t, [
    abs({ left: 0, top: 0 }, h("img", { src: c.cover, width: OG_WIDTH, height: OG_HEIGHT, style: { objectFit: "cover" } })),
    abs({ left: 0, top: 0, width: OG_WIDTH, height: 180, backgroundImage: `linear-gradient(180deg, ${alpha("ink", 0.55)} 0%, ${alpha("ink", 0)} 100%)` }),
    abs({ left: 0, top: 250, width: OG_WIDTH, height: OG_HEIGHT - 250, backgroundImage: `linear-gradient(180deg, ${alpha("ink", 0)} 0%, ${alpha("ink", 0.78)} 45%, ${alpha("ink", 0.94)} 100%)` }),
  ], [
    wordmark(t),
    h("div", { style: { display: "flex", flexDirection: "column", width: 900, gap: 14 } },
      h("div", { style: { display: "flex", alignSelf: "flex-start", height: 36, padding: "0 14px", borderRadius: 36, backgroundColor: t.accent, alignItems: "center", fontFamily: "Geist Mono", fontSize: 17, letterSpacing: 1.5, textTransform: "uppercase", color: color("ink") } }, c.eyebrow),
      h("div", { style: { display: "flex", fontSize: 68, fontWeight: 600, letterSpacing: -2.5, lineHeight: 1.02 } }, c.title),
      c.sub ? h("div", { style: { display: "flex", fontSize: 24, lineHeight: 1.35, color: t.ink, opacity: 0.9 } }, c.sub) : null,
      urlLine(t, c.path)),
  ]);
};
