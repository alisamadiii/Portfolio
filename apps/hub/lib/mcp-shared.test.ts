import { describe, expect, it } from "vitest";

import { createHttpError } from "@workspace/trpc/lib/cms/errors";
import {
  isValidMcpReturnTo,
  mcpCallbackUrl,
  mcpExclusionReason,
  mcpExclusionText,
  mcpNoProjectsText,
  publishErrorToHttp,
} from "@workspace/trpc/lib/cms/mcp-shared";

const PILOT = "https://pilot.example.com";

describe("isValidMcpReturnTo", () => {
  it("accepts exactly pilot's callback", () => {
    expect(mcpCallbackUrl(PILOT)).toBe(`${PILOT}/mcp/oauth/callback`);
    expect(isValidMcpReturnTo(`${PILOT}/mcp/oauth/callback`, PILOT)).toBe(true);
    expect(
      isValidMcpReturnTo(`${PILOT}/mcp/oauth/callback/`, `${PILOT}/`)
    ).toBe(true);
    expect(
      isValidMcpReturnTo(
        "http://localhost:3010/mcp/oauth/callback",
        "http://localhost:3010"
      )
    ).toBe(true);
  });

  it("rejects other origins, paths, queries and missing config", () => {
    expect(
      isValidMcpReturnTo("https://evil.example.com/mcp/oauth/callback", PILOT)
    ).toBe(false);
    expect(isValidMcpReturnTo(`${PILOT}/mcp/oauth/callback/x`, PILOT)).toBe(
      false
    );
    expect(isValidMcpReturnTo(`${PILOT}/other`, PILOT)).toBe(false);
    expect(isValidMcpReturnTo(`${PILOT}/mcp/oauth/callback?x=1`, PILOT)).toBe(
      false
    );
    expect(isValidMcpReturnTo(`${PILOT}/mcp/oauth/callback#f`, PILOT)).toBe(
      false
    );
    expect(
      isValidMcpReturnTo(`http://pilot.example.com/mcp/oauth/callback`, PILOT)
    ).toBe(false);
    expect(isValidMcpReturnTo(`${PILOT}/mcp/oauth/callback`, undefined)).toBe(
      false
    );
    expect(isValidMcpReturnTo(undefined, PILOT)).toBe(false);
    expect(isValidMcpReturnTo("not a url", PILOT)).toBe(false);
  });
});

describe("publishErrorToHttp", () => {
  // The hub has no @trpc/server dependency; publishErrorToHttp accepts
  // anything shaped like a TRPCError ({ code, message }).
  const TRPCError = class extends Error {
    code: string;
    constructor({ code, message }: { code: string; message?: string }) {
      super(message ?? code);
      this.code = code;
    }
  };
  const code = (error: unknown) => {
    const { status, body } = publishErrorToHttp(error);
    return `${status} ${body.code}`;
  };

  it("maps the publish preconditions and conflicts pilot distinguishes", () => {
    expect(
      code(
        new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Connect Netlify to host your website.",
        })
      )
      // DELIBERATE CHANGE (2026-12-02): Netlify removed; no needs_netlify code.
    ).toBe("412 error");
    expect(
      code(
        new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "The GitHub App is not installed.",
        })
      )
    ).toBe("412 error");
    expect(
      code(
        new TRPCError({
          code: "CONFLICT",
          message:
            "The live site changed while you were editing, so these edits can't be published automatically.",
        })
      )
    ).toBe("409 merge_conflict");
    expect(
      code(
        new TRPCError({
          code: "CONFLICT",
          message: "The session is busy. Try again in a moment.",
        })
      )
    ).toBe("409 busy");
  });

  it("maps access errors, including pilot-style plain HttpErrors", () => {
    expect(
      code(
        new TRPCError({ code: "FORBIDDEN", message: "Full access required." })
      )
    ).toBe("403 forbidden");
    expect(code(new TRPCError({ code: "UNAUTHORIZED" }))).toBe("403 forbidden");
    expect(
      code(
        new TRPCError({
          code: "NOT_FOUND",
          message: "This editing session has already ended.",
        })
      )
    ).toBe("404 forbidden");
    expect(
      code(new TRPCError({ code: "PAYMENT_REQUIRED", message: "Upgrade" }))
    ).toBe("402 forbidden");
    expect(
      code(createHttpError('You do not have permission to access "a/b".', 403))
    ).toBe("403 forbidden");
  });

  it("hides unknown failures behind a generic 500", () => {
    const { status, body } = publishErrorToHttp(
      new Error("ECONNRESET to pilot")
    );
    expect(status).toBe(500);
    expect(body.code).toBe("error");
    expect(body.error).not.toContain("ECONNRESET");
  });
});

describe("mcpExclusionReason", () => {
  it("lists editable projects whose plan has AI chat", () => {
    expect(
      mcpExclusionReason({ isAdmin: false, canEdit: true, hasAiChat: true })
    ).toBeNull();
  });

  // Workspace tiers removed 2026-12-01: admins are exempt from both checks
  // again (deliberately flips the "admins skip the role check only" case).
  it("names the role before the plan, and exempts admins from both", () => {
    expect(
      mcpExclusionReason({ isAdmin: false, canEdit: false, hasAiChat: true })
    ).toBe("role");
    expect(
      mcpExclusionReason({ isAdmin: false, canEdit: false, hasAiChat: false })
    ).toBe("role");
    expect(
      mcpExclusionReason({ isAdmin: false, canEdit: true, hasAiChat: false })
    ).toBe("plan");
    expect(
      mcpExclusionReason({ isAdmin: true, canEdit: false, hasAiChat: true })
    ).toBeNull();
    expect(
      mcpExclusionReason({ isAdmin: true, canEdit: false, hasAiChat: false })
    ).toBeNull();
  });

  it("explains each reason in one actionable sentence", () => {
    expect(
      mcpExclusionText({
        id: "1",
        name: "dad-portfolio",
        reason: "plan",
        plan: "Free",
      })
    ).toBe(
      // Tier wording removed with the tiers (2026-12-01).
      "dad-portfolio: AI editing isn't included in its Free plan. Upgrade the website's plan in the Client Hub to enable it."
    );
    expect(
      mcpExclusionText({ id: "1", name: "Site", reason: "role", plan: "" })
    ).toMatch(/view-only access.*content-editor/);
    expect(mcpNoProjectsText("a@b.c")).toMatch(
      /\(a@b\.c\) isn't linked to any website/
    );
    expect(mcpNoProjectsText(null)).toMatch(
      /^This Client Hub account isn't linked/
    );
  });
});
