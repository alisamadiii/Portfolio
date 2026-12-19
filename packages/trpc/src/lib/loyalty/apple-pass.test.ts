import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { LOYALTY_CARD_STYLES } from "@workspace/drizzle/schema";

import { boldStripSvg, passBackFields, renderStrip, stripSvg, textPath } from "./apple-pass";
import { DEFAULT_LOYALTY_DESIGN } from "./shared";

// The cover photo comes from R2 in production: a plain gray photo here.
vi.mock("./card-images", () => ({
  cardImage: async (key: string | null) =>
    key ? sharp({ create: { width: 1125, height: 432, channels: 3, background: "#808080" } }).jpeg().toBuffer() : null,
}));

const design = { ...DEFAULT_LOYALTY_DESIGN, rewardText: "A free coffee" };
const size = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  return [m.width, m.height];
};

describe("renderStrip", () => {
  for (const cardStyle of LOYALTY_CARD_STYLES) {
    for (const stampsRequired of [6, 8, 10, 12]) {
      it(`${cardStyle} with ${stampsRequired} stamps renders the three Wallet sizes`, async () => {
        const strip = await renderStrip({ ...design, cardStyle, stampsRequired, coverKey: null }, 3);
        expect(await size(strip.x3)).toEqual([1125, 432]);
        expect(await size(strip.x2)).toEqual([750, 288]);
        expect(await size(strip.x1)).toEqual([375, 144]);
      });
    }
  }

  it("photo with a cover keeps the strip size", async () => {
    const strip = await renderStrip({ ...design, cardStyle: "photo", coverKey: "loyalty/p/cover-abc.jpg" }, 2);
    expect(await size(strip.x3)).toEqual([1125, 432]);
  });

  it("poster falls back to the photo strip (the storeCard older iPhones show)", async () => {
    const a = await renderStrip({ ...design, cardStyle: "poster", coverKey: null }, 2);
    const b = await renderStrip({ ...design, cardStyle: "photo", coverKey: null }, 2);
    expect(a).toBe(b);
  });

  it("poster without a cover puts the poster artwork behind the fallback stamps", async () => {
    const plain = await renderStrip({ ...design, cardStyle: "poster", coverKey: null, posterKey: null }, 2);
    const art = await renderStrip({ ...design, cardStyle: "poster", coverKey: null, posterKey: "loyalty/p/poster-abc.jpg" }, 2);
    expect(art).not.toBe(plain);
    expect(await size(art.x3)).toEqual([1125, 432]);
    // The artwork (gray in the mock) shows through: the plain build is the flat #141414.
    const { dominant } = await sharp(art.x3).stats();
    expect(dominant.r).toBeGreaterThan(0x30);
  });

  it("poster with a cover keeps using the cover, not the artwork", async () => {
    const cover = await renderStrip({ ...design, cardStyle: "poster", coverKey: "loyalty/p/cover-abc.jpg", posterKey: "loyalty/p/poster-abc.jpg" }, 2);
    const photo = await renderStrip({ ...design, cardStyle: "photo", coverKey: "loyalty/p/cover-abc.jpg" }, 2);
    expect(cover).toBe(photo);
  });
});

describe("stripSvg", () => {
  const circles = (svg: string) => svg.match(/<circle /g)?.length ?? 0;

  it("draws one circle per stamp", () => {
    expect(circles(stripSvg({ ...design, stampsRequired: 10 }, 4))).toBe(10);
  });

  it("shows the gift in the last circle while it is empty", () => {
    expect(stripSvg({ ...design, stampsRequired: 8 }, 7)).toContain('opacity="0.8"');
    expect(stripSvg({ ...design, stampsRequired: 8 }, 8)).not.toContain('opacity="0.8"');
  });

  it("photo style darkens the cover left to right and uses white rings", () => {
    const svg = stripSvg({ ...design, cardStyle: "photo" }, 1, false);
    expect(svg).toContain('stop-opacity="0.62"');
    expect(svg).toContain('stop-opacity="0.15"');
    expect(svg).toContain('stroke="#FFFFFF"');
  });

  it("bold fills the progress bar in the stamp color only once there is a stamp", () => {
    expect(boldStripSvg({ ...design, cardStyle: "bold" }, 0)).not.toContain(`fill="${design.accent}"`);
    expect(boldStripSvg({ ...design, cardStyle: "bold" }, 3)).toContain(`fill="${design.accent}"`);
  });
});

describe("textPath", () => {
  const o = { x: 0, y: 100, size: 42, weight: 600 as const, color: "#FFFFFF" };

  it("draws text as an outline, with no <text> and no font name (no server fonts needed)", () => {
    const svg = boldStripSvg({ ...design, cardStyle: "bold" }, 5);
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("font-family");
    expect(textPath("5 / 8", o)).toMatch(/^<path d="M[^"]+" fill="#FFFFFF"\/>$/);
  });

  it("shrinks a long line to the width it has", () => {
    const xs = (p: string) => [...p.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]));
    const long = "3 more for a free full synthetic oil change with a tire rotation and a car wash";
    expect(Math.max(...xs(textPath(long, o)))).toBeGreaterThan(1029);
    expect(Math.max(...xs(textPath(long, { ...o, maxWidth: 1029 })))).toBeLessThanOrEqual(1030);
  });

  it("leaves the line out when the font has no glyph for a letter", () => {
    expect(textPath("3 more for چای", o)).toBe("");
  });
});

describe("passBackFields", () => {
  const base = {
    businessName: "Jax Auto Lab",
    design,
    member: { id: "m1", rewardsRedeemed: 2 },
    project: { slug: "jax-auto-lab", address: "12 Main St, Jacksonville, FL", hours: "Mon to Fri 8 to 5", websiteUrl: "jaxautolab.com" },
    reviewUrl: "https://g.page/r/abc/review",
  };

  it("keeps the order: news, address, hours, review, website, how, card, rewards", () => {
    expect(passBackFields(base).map((f) => f.key)).toEqual(["latest", "address", "hours", "review", "website", "how", "card", "redeemed"]);
  });

  it("skips what the business details don't have", () => {
    const fields = passBackFields({ ...base, project: { slug: "jax-auto-lab", address: " ", hours: null, websiteUrl: null }, reviewUrl: null });
    expect(fields.map((f) => f.key)).toEqual(["latest", "how", "card", "redeemed"]);
  });

  it("the news field is always there, so the first message is a change", () => {
    expect(passBackFields(base)[0]).toMatchObject({ key: "latest", value: "Nothing new yet.", changeMessage: "%@" });
    expect(passBackFields({ ...base, latestMessage: " Double stamps today " })[0]!.value).toBe("Double stamps today");
  });

  it("a website without a scheme becomes an https link with a short label", () => {
    const site = passBackFields(base).find((f) => f.key === "website")!;
    expect(site.value).toBe("https://jaxautolab.com");
    expect(site).toMatchObject({ attributedValue: '<a href="https://jaxautolab.com">jaxautolab.com</a>' });
  });
});
