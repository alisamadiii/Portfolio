import { describe, expect, it } from "vitest";

import { classifyFormSpam, summarizeContact } from "./ai";

// Live smoke through the Claude CLI provider (CHAT_AI_PROVIDER=claude-cli in
// apps/api/.env). Skipped when the test provider is not configured.
const live = process.env.CHAT_AI_PROVIDER === "claude-cli" && process.env.NODE_ENV !== "production";

describe.skipIf(!live)("inbox AI (live, Claude CLI)", () => {
  it("summarizes a chat and proposes a next step", async () => {
    const at = new Date();
    const r = await summarizeContact(
      [
        { who: "Visitor", text: "I want to book a brake inspection. Can someone call me back?", at },
        { who: "Assistant", text: "Of course. What name and phone number should the team use?", at },
        { who: "Visitor", text: "Maria Gonzalez, (904) 555-0182", at },
        { who: "Assistant", text: "Thanks Maria, the team will call you back.", at },
      ],
      "Jax Auto Lab"
    );
    expect(r.summary.length).toBeGreaterThan(20);
    expect(r.summary.toLowerCase()).toMatch(/brake|call/);
    expect(r.nextStep).toBeTruthy();
    expect(r.summary).not.toContain("—");
  }, 90_000);

  it("flags an SEO pitch and passes a real quote request", async () => {
    const pitch = await classifyFormSpam({ name: "Rahul", email: "rahul@seo-growth.biz", message: "Hi, I noticed your website is not ranking on Google. We can get you to page 1 in 30 days. Reply for a free audit." });
    expect(pitch.spam).toBe(true);
    const real = await classifyFormSpam({ name: "Jalynn Small", phone: "(904) 555-0199", message: "Looking to get the front bumper and wheel well repaired on my 2018 Civic. How much roughly?" });
    expect(real.spam).toBe(false);
  }, 120_000);
});
