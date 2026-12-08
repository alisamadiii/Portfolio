// Opens a Maps search with both extensions, clicks result N, dumps the place panel state.
import { chromium } from "playwright";
import path from "node:path";
const ours = path.resolve("dist");
const theirs = process.env.GMBE_DIR;
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-parity"), {
  headless: false, locale: "en-US", viewport: { width: 1500, height: 1000 },
  args: [`--disable-extensions-except=${ours},${theirs}`, `--load-extension=${ours},${theirs}`],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
page.on("console", (m) => /gbp|error/i.test(m.text()) && console.log("console:", m.text().slice(0, 200)));
await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(process.argv[2])}?hl=en`);
await page.waitForTimeout(8000);
await page.evaluate(() => document.querySelectorAll('[role="feed"] [role="article"] a[href*="/maps/place/"]')[0].click());
await page.waitForTimeout(10000);
console.log(await page.evaluate(() => {
  const host = document.querySelector('[data-gbp-audit="place"]');
  const theirs = [...document.querySelectorAll("[class*=gmb-everywhere]")].map((e) => e.className + " :: " + e.textContent.slice(0, 120));
  return JSON.stringify({ url: location.href.slice(0, 160), h1: document.querySelector("h1.DUwDvf")?.textContent, host: !!host, hostText: host?.shadowRoot?.textContent.slice(0, 200), theirs }, null, 1);
}));
await page.screenshot({ path: ".parity/debug-place.png" });
await ctx.close();
