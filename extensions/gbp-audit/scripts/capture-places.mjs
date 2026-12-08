// Saves the embedded place payload (APP_INITIALIZATION_STATE[3][6]) for every
// organic result of a Maps search, as parser fixtures.
// usage: node scripts/capture-places.mjs "<query>" <prefix> [max]
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const [query, prefix, max = "6"] = process.argv.slice(2);
const out = path.resolve("src/lib/google/__fixtures__");
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-profile"), {
  headless: false,
  locale: "en-US",
  viewport: { width: 1400, height: 900 },
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=en`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
let links = await page.$$eval('[role="feed"] a[href*="/maps/place/"]', (as) => [...new Set(as.map((a) => a.href))]);
// A query that matches one business lands straight on its place page.
if (!links.length && page.url().includes("/maps/place/")) links = [page.url()];
console.log("results", links.length);
for (const [i, href] of links.slice(0, Number(max)).entries()) {
  const res = await page.evaluate(async (u) => {
    const html = await (await fetch(u)).text();
    const k = "window.APP_INITIALIZATION_STATE=";
    const s = html.indexOf(k);
    const e = html.indexOf("window.APP_FLAGS", s);
    const state = JSON.parse(html.substring(s + k.length, e).trim().replace(/;$/, ""));
    let payload = state?.[3]?.[6] ?? "";
    let via = "init";
    if (!payload || payload.length < 6) {
      const m = html.match(/<link[^>]+href="([^"]*\/maps\/preview\/place[^"]*)"/);
      if (m) {
        payload = await (await fetch(m[1].replace(/&amp;/g, "&"))).text();
        via = "preview";
      }
    }
    return { payload, via };
  }, href);
  const file = `${prefix}-${i + 1}.place.txt`;
  fs.writeFileSync(path.join(out, file), JSON.stringify({ url: href, via: res.via, payload: res.payload }));
  let name = "?";
  try { name = JSON.parse(res.payload.slice(5))[6][11]; } catch {}
  console.log(file, res.via, res.payload.length, name);
  await page.waitForTimeout(400);
}
await ctx.close();
