// Dumps a skeleton of a Google page's DOM around business results.
// usage: node scripts/probe-dom.mjs "<url>" "<js expression returning string>"
import { chromium } from "playwright";
import path from "node:path";
const [url, expr] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-profile"), { headless: false, locale: "en-US", viewport: { width: 1400, height: 900 } });
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto(url);
await page.waitForTimeout(6000);
console.log(await page.evaluate(expr));
await ctx.close();
