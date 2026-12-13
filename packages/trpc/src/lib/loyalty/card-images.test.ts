import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("../r2", () => ({ deleteObject: vi.fn(), listAllObjects: vi.fn(async () => []), publicObjectUrl: (k: string | null) => (k ? `https://cdn.test/${k}` : null), putObject: vi.fn() }));

import { cardImageKey, cropCardImage, imagesInHtml, isPrivateAddress, isPublicHttpsUrl, pagesInHtml, staleCardImages } from "./card-images";

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#3D5A73" } }).jpeg().toBuffer();
const size = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  return [m.width, m.height, m.format];
};

describe("cropCardImage", () => {
  it("crops a cover to 1125×432 JPEG", async () => {
    expect(await size(await cropCardImage("cover", await photo(2000, 1500)))).toEqual([1125, 432, "jpeg"]);
  });

  it("crops poster artwork to 1035×1515 JPEG", async () => {
    expect(await size(await cropCardImage("poster", await photo(1200, 1800)))).toEqual([1035, 1515, "jpeg"]);
  });

  it("enlarges a 750 px photo (the smallest allowed)", async () => {
    expect(await size(await cropCardImage("cover", await photo(750, 500)))).toEqual([1125, 432, "jpeg"]);
  });

  it("refuses a photo under 750 px wide", async () => {
    await expect(cropCardImage("cover", await photo(749, 2000))).rejects.toThrow(/too small/);
  });

  it("refuses a file that isn't an image", async () => {
    await expect(cropCardImage("cover", Buffer.from("<html>not a photo</html>"))).rejects.toThrow(/isn't a photo/);
  });

  it("drops EXIF from the stored crop", async () => {
    const src = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#888888" } })
      .withExif({ IFD0: { Copyright: "someone" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(await cropCardImage("cover", src)).metadata()).exif).toBeUndefined();
  });

  it("the key sits in the project's folder and follows the content", async () => {
    const crop = await cropCardImage("cover", await photo(1200, 900));
    const key = cardImageKey("p1", "cover", crop);
    expect(key).toMatch(/^loyalty\/p1\/cover-[0-9a-f]{16}\.jpg$/);
    expect(cardImageKey("p1", "cover", crop)).toBe(key);
  });
});

describe("remote fetch guard", () => {
  it("accepts only https links to a real host name", () => {
    expect(isPublicHttpsUrl("https://jaxautolab.com/hero.jpg")).toBe(true);
    for (const bad of [
      "http://jaxautolab.com/hero.jpg",
      "https://127.0.0.1/a.jpg",
      "https://10.0.0.5/a.jpg",
      "https://[::1]/a.jpg",
      "https://localhost/a.jpg",
      "https://api.internal/a.jpg",
      "https://printer.local/a.jpg",
      "https://intranet/a.jpg",
      "https://user:pw@jaxautolab.com/a.jpg",
      "https://jaxautolab.com:8443/a.jpg",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(isPublicHttpsUrl(bad), bad).toBe(false);
    }
  });

  it("treats loopback, private, link-local and metadata addresses as private", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fc00::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "104.16.1.1", "2606:4700::1111"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe("imagesInHtml", () => {
  const html = `
    <meta property="og:image" content="/og.jpg">
    <img src="/img/shop.jpg" alt="">
    <img srcset="/img/a-400.jpg 400w, /img/a-1600.jpg 1600w" src="/img/a-400.jpg">
    <img src="/logo.svg"><img src="/img/favicon-32.png"><img src="data:image/png;base64,AAAA">
    <img src="http://insecure.example.org/x.jpg">
    <img src="https://127.0.0.1/secret.jpg">
    <div style="background-image: url('/img/hero.webp')"></div>
    <img src="/img/shop.jpg">`;

  it("finds og:image, img, the widest srcset entry and CSS backgrounds, absolute and deduped", () => {
    expect(imagesInHtml(html, "https://jaxautolab.com/about")).toEqual([
      "https://jaxautolab.com/og.jpg",
      "https://jaxautolab.com/img/shop.jpg",
      "https://jaxautolab.com/img/a-1600.jpg",
      "https://jaxautolab.com/img/hero.webp",
    ]);
  });
});

describe("pagesInHtml", () => {
  it("keeps same-site pages, gallery-like ones first", () => {
    const html = `<a href="/blog/post">b</a><a href="/gallery">g</a><a href="https://www.jaxautolab.com/contact#form">c</a><a href="https://other.com/x">o</a><a href="/menu.pdf">m</a><a href="/">home</a>`;
    expect(pagesInHtml(html, "https://jaxautolab.com/")).toEqual(["https://jaxautolab.com/gallery", "https://www.jaxautolab.com/contact", "https://jaxautolab.com/blog/post"]);
  });
});

describe("staleCardImages", () => {
  const id = "3f0c6f0e-1111-4222-8333-444455556666";
  const a = `loyalty/${id}/cover-0123456789abcdef.jpg`;
  const b = `loyalty/${id}/cover-fedcba9876543210.jpg`;
  const c = `loyalty/${id}/poster-0123456789abcdef.jpg`;

  it("drops the crops nothing points to and keeps the published and draft ones", () => {
    expect(staleCardImages(id, [a, b, c], [a, null, undefined])).toEqual([b, c]);
  });

  it("never touches raw uploads, other files or another project", () => {
    const other = "loyalty/9f0c6f0e-1111-4222-8333-444455556666/cover-0123456789abcdef.jpg";
    expect(staleCardImages(id, [`loyalty/${id}/raw/x-cover-0123456789abcdef.jpg`, `loyalty/${id}/share.png`, other], [])).toEqual([]);
  });
});
