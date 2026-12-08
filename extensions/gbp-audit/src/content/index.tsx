import { runJobIfAny } from "./jobs";
import { scanMaps } from "./maps";
import { installDocumentRules } from "./mount";

function tick() {
  try {
    if (location.pathname.startsWith("/maps")) scanMaps();
  } catch (e) {
    console.debug("[gbp-audit]", e);
  }
}

// Tabs we opened for a scrape (reviews, posts, rank) run their job and close.
runJobIfAny().then((ran) => {
  if (ran) return;
  installDocumentRules();
  tick();
  // Google's pages are SPAs that re-render lists constantly: a cheap 1s sweep
  // (only mounts where our host is missing) is more reliable than observers.
  setInterval(tick, 1000);
});
