// Parity check: loads our build (dist/) next to GMB Everywhere (unpacked copy,
// path in GMBE_DIR) and compares what each injects on Google Maps.
// usage: GMBE_DIR=/path/to/gmb-ext/src node scripts/parity.mjs "<query>" [runs] [--place]
//   default: compares categories on every search-result card
//   --place: also opens each result and compares the place-panel categories
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const query = args[0];
const runs = Number(args[1] ?? 1);
const withPlace = args.includes("--place");
const ours = path.resolve("dist");
const theirs = process.env.GMBE_DIR;
if (!theirs) throw new Error("set GMBE_DIR");

const ctx = await chromium.launchPersistentContext(path.resolve(".pw-parity"), {
  headless: false,
  locale: "en-US",
  viewport: { width: 1500, height: 1000 },
  args: [`--disable-extensions-except=${ours},${theirs}`, `--load-extension=${ours},${theirs}`],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = ctx.pages()[0] ?? (await ctx.newPage());
// GMB Everywhere opens a welcome tab on install; ignore other tabs.

const readCards = () =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll('[role="feed"] [role="article"]')].filter((c) =>
      c.querySelector('a[href*="/maps/place/"]')
    );
    return cards.map((c) => {
      const name = c.querySelector('a[href*="/maps/place/"]').getAttribute("aria-label");
      const host = c.querySelector('[data-gbp-audit="listing"]');
      const ourChips = host?.shadowRoot
        ? [...host.shadowRoot.querySelectorAll('span[title$="category"]')].map((s) => s.textContent.trim())
        : null;
      const ourState = host?.shadowRoot?.textContent.includes("Loading") ? "loading" : host ? "ready" : "missing";
      const box = c.querySelector(".category-list-display");
      const theirChips = box
        ? [...box.querySelectorAll(":scope > span")]
            .filter((s) => s.style.backgroundColor === "rgb(234, 209, 197)")
            .map((s) => s.textContent.trim())
        : null;
      return { name, ours: ourChips, ourState, theirs: theirChips };
    });
  });

const report = [];
for (let run = 1; run <= runs; run++) {
  await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=en`);
  // Both extensions fetch each listing; give them time, then scroll for more.
  let cards = [];
  for (let i = 0; i < 25; i++) {
    await sleep(1500);
    cards = await readCards();
    const pending = cards.filter((c) => c.ourState !== "ready" || !c.theirs);
    if (cards.length && !pending.length) break;
  }
  for (const c of cards) {
    const match = JSON.stringify(c.ours) === JSON.stringify(c.theirs);
    report.push({ run, surface: "search-card", name: c.name, match, ours: c.ours, theirs: c.theirs, state: c.ourState });
  }
  if (withPlace) {
    const n = Math.min(cards.length, 8);
    for (let i = 0; i < n; i++) {
      // DOM click: both extensions' bars sit over the card and would intercept a mouse click.
      await page.evaluate((idx) => document.querySelectorAll('[role="feed"] [role="article"] a[href*="/maps/place/"]')[idx].click(), i);
      let res = null;
      for (let t = 0; t < 20; t++) {
        await sleep(1000);
        res = await page.evaluate(() => {
          const h1 = document.querySelector("h1.DUwDvf")?.textContent.trim();
          const host = document.querySelector('[data-gbp-audit="place"]');
          const ours = host?.shadowRoot
            ? [...host.shadowRoot.querySelectorAll('span[title$="category"]')].map((s) => s.textContent.trim())
            : null;
          const box = document.querySelector('[class*="_gmb-everywhere-category"]');
          const theirs = box
            ? [...box.querySelectorAll("span")]
                .filter((s) => s.style.backgroundColor === "rgb(234, 209, 197)")
                .map((s) => s.textContent.trim())
            : null;
          return { h1, ours, theirs };
        });
        if (res.ours?.length && res.theirs?.length) break;
      }
      report.push({ run, surface: "place-panel", name: res.h1, match: JSON.stringify(res.ours) === JSON.stringify(res.theirs), ours: res.ours, theirs: res.theirs });
    }
  }
}

const out = path.resolve(".parity");
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, `${query.replace(/\W+/g, "-")}.json`);
fs.writeFileSync(file, JSON.stringify(report, null, 2));
// A check only counts against us when both sides produced a value and they differ,
// or when we produced nothing and they did.
for (const r of report) {
  const has = (x) => Array.isArray(x) && x.length > 0;
  r.status = r.match ? "match" : !has(r.theirs) && has(r.ours) ? "theirs-missing" : !has(r.ours) && has(r.theirs) ? "ours-missing" : "different";
}
const bad = report.filter((r) => r.status === "ours-missing" || r.status === "different");
const theirsMissing = report.filter((r) => r.status === "theirs-missing").length;
console.log(`${report.length} checks: ${report.filter((r) => r.match).length} match, ${theirsMissing} only ours loaded, ${bad.length} WRONG → ${file}`);
for (const b of bad) console.log("MISMATCH", b.run, b.surface, b.name, "\n  ours:  ", JSON.stringify(b.ours), "\n  theirs:", JSON.stringify(b.theirs));
await page.screenshot({ path: path.join(out, `${query.replace(/\W+/g, "-")}.png`) });
await ctx.close();
