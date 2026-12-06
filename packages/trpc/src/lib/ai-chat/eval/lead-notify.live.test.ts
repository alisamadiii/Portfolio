import { and, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, hubChatConversation, hubChatMessage } from "@workspace/drizzle/schema";

import { conversationById, startConversation } from "../conversations";
import { runTurn } from "../engine";

// Live check (Claude Code login, CHAT_EMAIL_DRY_RUN=1): a real, non-sandbox
// quote flow creates one chat lead and logs exactly one notification.
//   CHAT_EVAL=1 CHAT_AI_PROVIDER=claude-cli npx vitest run lead-notify.live
const enabled = process.env.CHAT_EVAL === "1";
const PROJECT = "a36d9537-0a9f-4ed3-b6a7-8f58b81b5755"; // Jax Auto Lab
const VISITOR = "eval-leadnotify-" + Math.random().toString(36).slice(2, 10);

describe.skipIf(!enabled)("chat lead → owner email", () => {
  afterAll(async () => {
    const convs = await db.select({ id: hubChatConversation.id }).from(hubChatConversation).where(like(hubChatConversation.visitorId, "eval-leadnotify-%"));
    for (const c of convs) {
      await db.delete(agencyLead).where(eq(agencyLead.externalId, `chat:${c.id}`));
      await db.delete(hubChatMessage).where(eq(hubChatMessage.conversationId, c.id));
      await db.delete(hubChatConversation).where(eq(hubChatConversation.id, c.id));
    }
  });

  it("emails once for the new lead, not again on the update", async () => {
    const logs: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((...a) => { logs.push(a.join(" ")); });
    const conv = await startConversation({ projectId: PROJECT, visitorId: VISITOR, startPage: "/eval", sandbox: false });
    const say = async (text: string) => runTurn({ conversation: (await conversationById(conv.id, PROJECT))!, text, emit: () => {} });
    await say("Hi, I'd like a quote for brakes.");
    await say("I'm Maria Gonzalez, (904) 555-0182. Just the quote for front brakes, that's all.");
    await new Promise((r) => setTimeout(r, 1500));
    const lead = await db.query.agencyLead.findFirst({ where: and(eq(agencyLead.projectId, PROJECT), eq(agencyLead.externalId, `chat:${conv.id}`)) });
    expect(lead?.source).toBe("chat");
    expect(lead?.phone).toContain("555-0182");
    const notices = logs.filter((l) => l.includes("[lead-notify] dry run"));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatch(/would email \S+@\S+: "New lead from Maria Gonzalez"/);
    // A later detail in the same chat updates the lead, no second email.
    await say("Also my email is maria@example.com, add that to the request please.");
    await new Promise((r) => setTimeout(r, 1500));
    expect(logs.filter((l) => l.includes("[lead-notify] dry run"))).toHaveLength(1);
    spy.mockRestore();
  }, 240_000);
});
