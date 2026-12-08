import { describe, expect, it } from "vitest";

import { gaPrompt, gtagSnippet, leadsPrompt, reviewsPrompt, reviewsWidgetPrompt } from "@/lib/embed-prompts";

const args = { apiUrl: "https://api.example.test", projectId: "3f2a1b4c-0000-4000-8000-123456789abc" };

// Every name below is read by apps/api/public/leads.js or reviews.js. If a
// prompt drops one, the AI installing the site will miss that feature.
const LEADS_CONTRACT = [
  'data-lead-form="Contact"',
  "full_name",
  "first_name + last_name",
  "email",
  "tel",
  "message",
  "_hp",
  "data-success",
  "data-redirect",
  "data-conversion",
  "send_to",
  "[data-lead-message]",
  "lead:beforesubmit",
  "lead:success",
  "lead:error",
  "event.detail = { status, message }",
  "preventDefault()",
  "data-lead-fallback",
  "defaultPrevented",
];

const REVIEWS_CONTRACT = [
  "[data-reviews-rating]",
  "[data-reviews-count]",
  "[data-reviews-name]",
  "a[data-reviews-write]",
  "a[data-reviews-maps]",
  "<template data-review-template>",
  'data-review="stars"',
  'data-review="text"',
  'data-review="author"',
  'data-review="date"',
  'data-review="photo"',
  'data-review="reply"',
  'data-review="link"',
  "data-limit",
  "default 20, max 50",
  "window.hubReviews",
  "reviews:load",
  "reviews:render",
  "reviews:error",
  "astro:after-swap",
  "data-review-rendered",
];

describe("leadsPrompt", () => {
  const prompt = leadsPrompt(args);

  it("includes the exact script tag for the project", () => {
    expect(prompt).toContain(
      `<script src="${args.apiUrl}/leads.js" data-key="${args.projectId}" defer></script>`
    );
  });

  it("names every attribute and event leads.js reads", () => {
    for (const name of LEADS_CONTRACT) expect(prompt, name).toContain(name);
  });

  it("includes the example form verbatim", () => {
    expect(prompt).toContain('<input name="_hp" type="text" style="display:none" tabindex="-1" autocomplete="off" />');
    expect(prompt).toContain('<textarea name="message" placeholder="How can we help?"></textarea>');
  });

  it("tells the AI the rules and what to report back", () => {
    expect(prompt).toContain("Do not call the API endpoint directly");
    expect(prompt).toContain("allowed domains");
    expect(prompt).toContain("When you are done, tell me:");
  });

  it("has no em dash", () => {
    expect(prompt).not.toContain("—");
  });

  // 2026-12-06: when leads.js is blocked or the hub is down, a data-lead-form
  // form has no action, so the browser reloads the page and the lead is lost.
  // The prompt teaches the site to hide the form and show phone + email instead.
  // Detection relies on leads.js calling preventDefault() in the capture phase.
  it("teaches the fallback for when the script is down", () => {
    expect(prompt).toContain("4. Fallback when the script is down.");
    expect(prompt).toContain("event.defaultPrevented) return;");
    expect(prompt).toContain('form.setAttribute("data-lead-fallback", "1");');
    expect(prompt).toContain("form.hidden = true;");
    expect(prompt).toContain('<a href="tel:');
    expect(prompt).toContain('<a href="mailto:');
    expect(prompt).toContain('document.addEventListener("lead:error"');
    expect(prompt).toContain("status === 0 || status === 403 || status === 404 || status >= 500");
    expect(prompt).toContain("400 and 429 are about one submission");
  });

  it("asks for the site's phone and email when the hub has no phone", () => {
    expect(prompt).toContain('var PHONE = "...";');
    expect(prompt).toContain("Fill PHONE and EMAIL with the phone number and email address already shown on my site");
    expect(prompt).toContain("3. The phone and email the fallback shows");
  });

  it("pre-fills the hub's business phone when it is set", () => {
    const withPhone = leadsPrompt({ ...args, phone: "(904) 274-2126" });
    expect(withPhone).toContain('var PHONE = "(904) 274-2126";');
    expect(withPhone).toContain("PHONE is already my business phone from my hub");
    expect(withPhone).not.toContain('var PHONE = "...";');
    expect(withPhone).not.toContain("—");
  });

  it("treats an empty hub phone like no phone", () => {
    expect(leadsPrompt({ ...args, phone: "" })).toContain('var PHONE = "...";');
    expect(leadsPrompt({ ...args, phone: null })).toContain('var PHONE = "...";');
  });
});

describe("reviewsPrompt", () => {
  const prompt = reviewsPrompt(args);

  it("includes the exact script tag for the project", () => {
    expect(prompt).toContain(
      `<script src="${args.apiUrl}/reviews.js" data-key="${args.projectId}" defer></script>`
    );
  });

  it("names every attribute and event reviews.js reads", () => {
    for (const name of REVIEWS_CONTRACT) expect(prompt, name).toContain(name);
  });

  it("includes the example markup verbatim and the 5-star rule", () => {
    expect(prompt).toContain(
      '<figcaption><span data-review="author"></span>, <time data-review="date"></time></figcaption>'
    );
    expect(prompt).toContain("<a data-reviews-write>Leave us a review</a>");
    expect(prompt).toContain("Only 5-star reviews with written text are returned");
  });

  it("tells the AI the rules and what to report back", () => {
    expect(prompt).toContain("Do not call the API endpoint directly");
    expect(prompt).toContain("allowed domains");
    expect(prompt).toContain("When you are done, tell me:");
  });

  it("has no em dash", () => {
    expect(prompt).not.toContain("—");
  });

  // 2026-11-18: two client sites showed "Read all  264  on Google" because
  // their button was inline-flex with a gap, so the count span and the text
  // around it became three flex items. The script cannot fix that; the AI
  // has to wrap the whole label in one element.
  it("warns about flex gap buttons around a filled-in span", () => {
    expect(prompt).toContain("inline-flex with a gap");
    expect(prompt).toContain('<a class="btn"><span>Read all <span data-reviews-count></span> reviews on Google</span></a>');
  });
});

describe("gtagSnippet", () => {
  const snippet = gtagSnippet("G-ABC123XYZ");

  it("is Google's standard tag with the id in both places", () => {
    expect(snippet).toContain('<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ"></script>');
    expect(snippet).toContain("gtag('config', 'G-ABC123XYZ');");
    expect(snippet).toContain("window.dataLayer = window.dataLayer || [];");
  });
});

describe("gaPrompt", () => {
  const prompt = gaPrompt({ measurementId: "G-ABC123XYZ" });

  it("includes the snippet verbatim and the id in the instructions", () => {
    expect(prompt).toContain(gtagSnippet("G-ABC123XYZ"));
    expect(prompt).toContain("Keep the tag ID exactly G-ABC123XYZ.");
  });

  it("covers the shared-layout placement per framework and the double-tag case", () => {
    expect(prompt).toContain("Astro:");
    expect(prompt).toContain("Next.js App Router:");
    expect(prompt).toContain("gtag('config', 'G-ABC123XYZ'); after the existing config line");
  });

  it("tells the AI what to report back and has no em dash", () => {
    expect(prompt).toContain("When you are done, tell me:");
    expect(prompt).not.toContain("—");
  });
});

// The hub shows the prompt in a 6-line clamp; keep each one short enough to
// paste comfortably into a chat box.
describe("prompt length", () => {
  // 2026-12-06: the leads prompt carries the ~30-line fallback snippet, so its
  // cap is higher than the others. Deliberate change from 65.
  it("stays around 60 lines", () => {
    expect(leadsPrompt(args).split("\n").length).toBeLessThanOrEqual(90);
    expect(reviewsPrompt(args).split("\n").length).toBeLessThanOrEqual(65);
    expect(gaPrompt({ measurementId: "G-ABC123XYZ" }).split("\n").length).toBeLessThanOrEqual(65);
  });
});

// 2026-12-08: the reviews widget (Google → Website widget) prompt.
describe("reviewsWidgetPrompt", () => {
  const prompt = reviewsWidgetPrompt(args);
  it("installs reviews-widget.js with the project key and one placeholder", () => {
    expect(prompt).toContain(`<script src="${args.apiUrl}/reviews-widget.js" data-key="${args.projectId}" defer></script>`);
    expect(prompt).toContain("<div data-ah-reviews></div>");
  });
  it("stays short and has no em dash", () => {
    expect(prompt.split("\n").length).toBeLessThanOrEqual(65);
    expect(prompt).not.toContain("—");
  });
});
