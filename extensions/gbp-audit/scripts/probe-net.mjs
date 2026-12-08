// Loads a URL in installed Chrome, records responses containing a needle, runs an optional expression.
// usage: node scripts/probe-net.mjs "<url>" "<needle>" ["<expr>"]
import { chromium } from "playwright";
import path from "node:path";
const [url, needle, expr] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-chrome"), {
  channel: "chrome", headless: false, locale: "en-US", viewport: { width: 1400, height: 950 },
  ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const hits = [];
page.on("response", async (r) => {
  try {
    const t = await r.text();
    if (t.includes(needle)) hits.push(`${r.request().method()} ${r.url().slice(0, 220)} (${t.length}) …${t.slice(Math.max(0, t.indexOf(needle) - 150), t.indexOf(needle) + 150).replace(/\s+/g, " ")}`);
  } catch {}
});
await page.goto(url);
await page.waitForTimeout(6000);
if (expr) console.log("EXPR:", await page.evaluate(expr));
await page.waitForTimeout(4000);
console.log(hits.join("\n\n") || "no hits");
await page.screenshot({ path: ".parity/probe-net.png" });
await ctx.close();
