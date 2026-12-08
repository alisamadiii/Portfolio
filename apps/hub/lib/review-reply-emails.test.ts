import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";

import ReviewReplyApprovalEmail from "@workspace/email/emails/review-reply-approval";
import ReviewReplyPostedEmail from "@workspace/email/emails/review-reply-posted";
import { signReplyLink, verifyReplyLink } from "@workspace/trpc/lib/reply-link-shared";

// 2026-12-08: review emails with a no-login "Approve and post" link (/r/<token>).

describe("reply link", () => {
  const secret = "test-secret";
  const data = { replyId: "a2b0c6c4-0000-4000-8000-000000000001", projectId: "38405111-579a-413f-a171-84cb94c0cb18" };
  it("round-trips the reply and project", () => {
    expect(verifyReplyLink(signReplyLink(data, secret), secret)).toMatchObject(data);
  });
  it("rejects a tampered token", () => {
    const token = signReplyLink(data, secret);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...data, replyId: "other", exp: 9e9 })).toString("base64url");
    expect(verifyReplyLink(`${forged}.${sig}`, secret)).toBeNull();
    expect(verifyReplyLink(`${body}.${sig}x`, secret)).toBeNull();
    expect(verifyReplyLink("garbage", secret)).toBeNull();
  });
  it("rejects a token signed with another secret", () => {
    expect(verifyReplyLink(signReplyLink(data, "other-secret"), secret)).toBeNull();
  });
  it("expires after 14 days", () => {
    const now = Date.UTC(2026, 11, 8);
    const token = signReplyLink(data, secret, undefined, now);
    expect(verifyReplyLink(token, secret, now + 13 * 86_400_000)).toMatchObject(data);
    expect(verifyReplyLink(token, secret, now + 15 * 86_400_000)).toBe("expired");
  });
});

describe("review emails", () => {
  it("the approval email carries the approve link and the draft (low tone)", async () => {
    const html = await render(ReviewReplyApprovalEmail(ReviewReplyApprovalEmail.PreviewProps));
    expect(html).toContain("https://app.alisamadii.com/r/preview-token");
    expect(html).toContain("Approve and post");
    expect(html).toContain("needs a careful reply");
  });
  it("the good-review tone reads differently", async () => {
    const html = await render(ReviewReplyApprovalEmail({ ...ReviewReplyApprovalEmail.PreviewProps, rating: 5, tone: "good" }));
    expect(html).toContain("your reply is ready");
  });
  it("the posted email shows the reply that went live", async () => {
    const html = await render(ReviewReplyPostedEmail(ReviewReplyPostedEmail.PreviewProps));
    expect(html).toContain("Reply posted on Google");
    expect(html).toContain("See it on Google");
  });
});

// 2026-12-08: no `white-space: pre-wrap` in the review emails (mobile mail apps
// showed stray indentation and gaps). Blank lines become separate paragraphs.
describe("review email text blocks", () => {
  it("splits the reply into paragraphs without pre-wrap", async () => {
    const html = await render(
      ReviewReplyPostedEmail({ ...ReviewReplyPostedEmail.PreviewProps, reply: "Thank you, Trixie!\n\nThe Jax Auto Lab team" })
    );
    expect(html).not.toMatch(/pre-wrap|pre-line/);
    expect(html).toMatch(/Thank you, Trixie!<\/p>/);
    const approval = await render(ReviewReplyApprovalEmail(ReviewReplyApprovalEmail.PreviewProps));
    expect(approval).not.toMatch(/pre-wrap|pre-line/);
  });
});
