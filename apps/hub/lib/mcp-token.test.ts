import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { signEditToken, signScopedToken, verifyScopedToken } from "@workspace/trpc/lib/cms/edit-token";

const SECRET = "test-secret";
const now = Math.floor(Date.now() / 1000);

/** Byte-for-byte what content-pilot's `signHmacToken` produces. */
const pilotSign = (payload: unknown, secret = SECRET) => {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
};

describe("signScopedToken / verifyScopedToken", () => {
  it("round-trips and carries the scope + exp", () => {
    const token = signScopedToken({ scope: "mcp-grant", sub: "u1", nonce: "n" }, SECRET, 300);
    const payload = verifyScopedToken<{ sub: string; nonce: string }>(token, "mcp-grant", SECRET);
    expect(payload).toMatchObject({ scope: "mcp-grant", sub: "u1", nonce: "n" });
    expect(payload!.exp).toBeGreaterThan(now);
    expect(payload!.exp).toBeLessThanOrEqual(now + 301);
  });

  it("verifies tokens pilot signs (mcp-hub) and rejects other scopes", () => {
    const token = pilotSign({ scope: "mcp-hub", sub: "u1", exp: now + 60 });
    expect(verifyScopedToken(token, "mcp-hub", SECRET)).toMatchObject({ sub: "u1" });
    expect(verifyScopedToken(token, "mcp-grant", SECRET)).toBeNull();
    expect(verifyScopedToken(pilotSign({ projectId: "p", exp: now + 60 }), "mcp-hub", SECRET)).toBeNull();
    expect(verifyScopedToken(pilotSign({ projectId: "p", scope: "import", exp: now + 60 }), "mcp-hub", SECRET)).toBeNull();
  });

  it("a hub-minted grant decodes to the shape pilot expects", () => {
    const token = signScopedToken(
      { scope: "mcp-grant", sub: "u1", email: "a@b.c", name: "A", nonce: "state-1" },
      SECRET,
      300
    );
    const [body] = token.split(".");
    const decoded = JSON.parse(Buffer.from(body!, "base64url").toString("utf8"));
    expect(Object.keys(decoded).sort()).toEqual(["email", "exp", "name", "nonce", "scope", "sub"]);
    expect(decoded.exp - now).toBeLessThanOrEqual(300);
  });

  it("rejects expired, far-future (maxTtl), tampered, malformed and unsigned input", () => {
    expect(verifyScopedToken(pilotSign({ scope: "mcp-hub", sub: "u1", exp: now - 1 }), "mcp-hub", SECRET)).toBeNull();
    expect(
      verifyScopedToken(pilotSign({ scope: "mcp-hub", sub: "u1", exp: now + 3600 }), "mcp-hub", SECRET, {
        maxTtlSeconds: 300,
      })
    ).toBeNull();
    expect(verifyScopedToken(pilotSign({ scope: "mcp-hub", sub: "u1", exp: now + 60 }, "other"), "mcp-hub", SECRET)).toBeNull();
    const good = pilotSign({ scope: "mcp-hub", sub: "u1", exp: now + 60 });
    expect(verifyScopedToken(`${good}x`, "mcp-hub", SECRET)).toBeNull();
    expect(verifyScopedToken("a.b.c", "mcp-hub", SECRET)).toBeNull();
    expect(verifyScopedToken("", "mcp-hub", SECRET)).toBeNull();
    expect(verifyScopedToken(null, "mcp-hub", SECRET)).toBeNull();
    expect(verifyScopedToken(good, "mcp-hub", undefined)).toBeNull();
    expect(verifyScopedToken(pilotSign({ scope: "mcp-hub", sub: "u1", exp: "soon" }), "mcp-hub", SECRET)).toBeNull();
  });
});

describe("signEditToken (canvas editor token)", () => {
  const P1 = "11111111-1111-4111-8111-111111111111";
  const decode = (token: string) => JSON.parse(Buffer.from(token.split(".")[0]!, "base64url").toString("utf8"));

  it("carries the plan's edit caps only when passed, with exactly the documented keys", () => {
    const capped = decode(signEditToken({ projectId: P1, limits: { editsPerDay: 15, editsPerMonth: 60 } }, SECRET));
    expect(Object.keys(capped).sort()).toEqual(["exp", "limits", "projectId"]);
    expect(capped.limits).toEqual({ editsPerDay: 15, editsPerMonth: 60 });
    const uncapped = decode(signEditToken({ projectId: P1 }, SECRET));
    expect(Object.keys(uncapped).sort()).toEqual(["exp", "projectId"]);
  });

  it("keeps a null cap as JSON null (pilot's parseEditLimits accepts null = unlimited in that scope)", () => {
    const token = signEditToken({ projectId: P1, limits: { editsPerDay: null, editsPerMonth: 60 } }, SECRET);
    expect(decode(token).limits).toEqual({ editsPerDay: null, editsPerMonth: 60 });
  });
});
