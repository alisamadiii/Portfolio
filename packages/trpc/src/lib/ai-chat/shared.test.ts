import { describe, expect, it } from "vitest";

import {
  compilePlaybook,
  embedSnippet,
  estimateTokens,
  formatPrice,
  higherOutcome,
  isEmail,
  luminance,
  normalizePhone,
  onAccent,
  pathMatches,
  sanitizeText,
} from "./shared";

describe("sanitizeText", () => {
  it("strips tags, control chars and caps length", () => {
    expect(sanitizeText("<b>hi</b> <script>alert(1)</script>there")).toBe("hi alert(1) there");
    expect(sanitizeText("a\u0000b\u0007c")).toBe("abc");
    expect(sanitizeText("x".repeat(5000)).length).toBe(2000);
    expect(sanitizeText("  many   spaces \n\n\n\n lines ")).toBe("many spaces \n\n lines");
  });
  it("handles non-strings", () => {
    expect(sanitizeText(null)).toBe("");
    expect(sanitizeText(42)).toBe("42");
  });
});

describe("theme math", () => {
  it("uses ink on light accents and white on dark ones", () => {
    expect(onAccent("#FC8464")).toBe("#1D1D1F"); // coral
    expect(onAccent("#FFD60A")).toBe("#1D1D1F"); // yellow
    expect(onAccent("#2563EB")).toBe("#FFFFFF"); // blue
    expect(onAccent("#1F9D55")).toBe("#1D1D1F"); // green: ink contrast 4.8 beats white 3.5
    expect(onAccent("#7C3AED")).toBe("#FFFFFF"); // purple
    expect(onAccent("#1D1D1F")).toBe("#FFFFFF"); // ink
    expect(onAccent("#fff")).toBe("#1D1D1F"); // 3-digit hex
  });
  it("luminance is monotonic", () => {
    expect(luminance("#000000")).toBeCloseTo(0);
    expect(luminance("#FFFFFF")).toBeCloseTo(1);
  });
});

describe("pathMatches (data-pages / data-hide globs)", () => {
  it("matches exact paths and single-segment wildcards", () => {
    expect(pathMatches("/contact", "/contact")).toBe(true);
    expect(pathMatches("/contact", "/contact/")).toBe(true);
    expect(pathMatches("/services/*", "/services/brakes")).toBe(true);
    expect(pathMatches("/services/*", "/services/brakes/detail")).toBe(false);
    expect(pathMatches("/services/**", "/services/brakes/detail")).toBe(true);
  });
  it("takes comma lists and ignores blanks", () => {
    expect(pathMatches("/a, /b", "/b")).toBe(true);
    expect(pathMatches("", "/anything")).toBe(false);
    expect(pathMatches("/checkout", "/cart")).toBe(false);
  });
  it("escapes regex characters in patterns", () => {
    expect(pathMatches("/price+tax", "/price+tax")).toBe(true);
    expect(pathMatches("/a.b", "/axb")).toBe(false);
  });
});

describe("outcome precedence", () => {
  it("lead beats needs_reply beats answered", () => {
    expect(higherOutcome(null, "answered")).toBe("answered");
    expect(higherOutcome("answered", "needs_reply")).toBe("needs_reply");
    expect(higherOutcome("needs_reply", "answered")).toBe("needs_reply");
    expect(higherOutcome("needs_reply", "lead")).toBe("lead");
    expect(higherOutcome("lead", "needs_reply")).toBe("lead");
  });
});

describe("contact validation", () => {
  it("accepts real phone shapes and rejects junk", () => {
    expect(normalizePhone("(904) 555-0182")).toBe("(904) 555-0182");
    expect(normalizePhone("+1 904 555 0182")).toBe("+1 904 555 0182");
    expect(normalizePhone("9045550182")).toBe("9045550182");
    expect(normalizePhone("call me")).toBeNull();
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("12-34")).toBeNull();
  });
  it("checks emails loosely", () => {
    expect(isEmail("maria@example.com")).toBe(true);
    expect(isEmail("nope")).toBe(false);
    expect(isEmail("a@b")).toBe(false);
  });
});

describe("compilePlaybook", () => {
  it("turns steps into a numbered playbook", () => {
    const out = compilePlaybook("Capture leads", [
      { type: "when", text: "Someone wants a quote." },
      { type: "ask", text: "What name and phone?", required: ["name", "phone"] },
      { type: "do", tool: "save_lead", text: "Save the visitor" },
      { type: "say", text: "Thanks {name}." },
    ]);
    expect(out).toContain("Capture leads. When: Someone wants a quote.");
    expect(out).toContain('1. Ask: "What name and phone?" (required: name, phone).');
    expect(out).toContain("2. Call the save_lead tool to save the visitor.");
    expect(out).toContain('3. Say: "Thanks {name}."');
  });
  it("defaults the trigger when no when-step exists", () => {
    expect(compilePlaybook("X", [{ type: "say", text: "hi" }])).toContain("When: the visitor asks for this");
  });
});

describe("misc helpers", () => {
  it("formats prices", () => {
    expect(formatPrice(1990000)).toBe("$19,900");
    expect(formatPrice(175)).toBe("$1.75");
    expect(formatPrice(null)).toBe("");
  });
  it("estimates tokens at 4 chars each", () => {
    expect(estimateTokens("abcdefgh")).toBe(2);
  });
  it("the snippet carries the project id as data-key, like the forms snippet", () => {
    const snippet = embedSnippet("https://api.alisamadii.com", "a36d9537-0a9f-4ed3-b6a7-8f58b81b5755");
    expect(snippet).toContain('data-key="a36d9537-0a9f-4ed3-b6a7-8f58b81b5755"');
    expect(snippet).not.toContain("data-site");
  });
});
