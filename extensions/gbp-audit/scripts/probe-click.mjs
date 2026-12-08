// Clicks the first organic Maps result and records every place-ish XHR Maps makes.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
const [query, name] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-profile"), { headless: false, locale: "en-US", viewport: { width: 1400, height: 900 } });
const page = ctx.pages()[0] ?? (await ctx.newPage());
const hits = [];
page.on("response", async (r) => {
  const u = r.url();
  if (/google\.com\/(maps\/preview|maps\/rpc|search\?tbm=map|\$rpc|maps\/vt\/)/.test(u) && !/vt\//.test(u)) {
    try { hits.push({ url: u, body: await r.text() }); } catch {}
  }
});
await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=en`);
await page.waitForTimeout(5000);
hits.length = 0;
await page.locator('[role="feed"] a[href*="/maps/place/"]').first().click();
await page.waitForTimeout(6000);
await page.getByRole("tab", { name: /About/ }).click().catch(() => {});
await page.waitForTimeout(4000);
fs.writeFileSync(path.resolve(`src/lib/google/__fixtures__/${name}.click.json`), JSON.stringify(hits));
for (const h of hits) console.log(h.body.length, h.url.slice(0, 160));
await ctx.close();
