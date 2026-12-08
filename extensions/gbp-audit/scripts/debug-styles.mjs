// Prints computed styles of our injected UI on a Maps search (style debugging).
import { chromium } from "playwright";
import path from "node:path";
const ours = path.resolve("dist");
const ctx = await chromium.launchPersistentContext(path.resolve(".pw-debug"), {
  headless: false, locale: "en-US", viewport: { width: 1500, height: 1000 },
  args: [`--disable-extensions-except=${ours}`, `--load-extension=${ours}`],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
page.on("console", (m) => m.text().includes("gbp") && console.log("console:", m.text()));
await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(process.argv[2] ?? "dentist near Jacksonville FL")}?hl=en`);
await page.waitForTimeout(9000);
console.log(await page.evaluate(() => {
  const host = document.querySelector('[data-gbp-audit="listing"]');
  if (!host) return "no host";
  const sr = host.shadowRoot;
  const sheet = sr.adoptedStyleSheets[0];
  const btn = sr.querySelector("button[title]");
  const chip = sr.querySelector('span[title$="category"]');
  const cs = (el, props) => props.map((p) => p + "=" + getComputedStyle(el).getPropertyValue(p)).join(" ");
  return [
    "rules " + sheet.cssRules.length,
    "first rules: " + [...sheet.cssRules].slice(0, 6).map((r) => r.cssText.slice(0, 80)).join(" || "),
    "btn class: " + btn.className,
    "btn " + cs(btn, ["height", "border-top-width", "border-top-style", "background-color", "padding-left", "border-radius"]),
    "chip " + cs(chip, ["height", "padding-left", "background-color"]),
    "host --spacing=" + getComputedStyle(sr.firstElementChild).getPropertyValue("--spacing"),
  ].join("\n");
}));
await ctx.close();
