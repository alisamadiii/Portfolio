// Probe Google Search pages with installed Chrome (fewer bot checks than bundled Chromium).
// usage: node scripts/probe-search.mjs "<url>" "<js expression>"
import { chromium } from "playwright";
import path from "node:path";
const [url, expr] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-chrome"), {
  channel: "chrome",
  headless: false,
  locale: "en-US",
  viewport: { width: 1400, height: 950 },
  ignoreDefaultArgs: ["--enable-automation"],
  args: ["--disable-blink-features=AutomationControlled"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto(url);
await page.waitForTimeout(7000);
if (process.env.INJECT) await page.addScriptTag({ path: path.resolve(process.env.INJECT) });
console.log(await page.evaluate(expr ?? "location.href"));
await page.screenshot({ path: ".parity/probe-search.png" });
await ctx.close();
