// Test-only bundle: exposes the DOM scrapers on window for scripts/probe-*.mjs.
import * as posts from "./posts-dom";
import * as reviews from "./reviews-dom";

(window as unknown as { __gbp: unknown }).__gbp = { ...reviews, ...posts };
