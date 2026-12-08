// Captures raw Google Maps payloads for parser fixtures.
// usage: node scripts/capture.mjs "<maps url>" <name>
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const [url, name] = process.argv.slice(2);
const out = path.resolve("src/lib/google/__fixtures__");
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-profile"), {
  headless: false,
  locale: "en-US",
  viewport: { width: 1400, height: 900 },
  geolocation: { latitude: 30.3322, longitude: -81.6557 },
  permissions: ["geolocation"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const hits = [];
page.on("response", async (r) => {
  const u = r.url();
  if (/\/maps\/preview\/place|\/search\?tbm=map|\/maps\/rpc\/|\/maps\/preview\/review/.test(u)) {
    try { hits.push({ url: u, body: await r.text() }); } catch {}
  }
});
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(8000);
const init = await page.evaluate(() => JSON.stringify(window.APP_INITIALIZATION_STATE ?? null));
fs.writeFileSync(path.join(out, `${name}.init.json`), init);
fs.writeFileSync(path.join(out, `${name}.net.json`), JSON.stringify(hits));
await page.screenshot({ path: path.join(out, `${name}.png`) });
console.log("title", await page.title(), "init bytes", init.length, "net", hits.map((h) => h.url.slice(0, 90) + " " + h.body.length));
await ctx.close();
