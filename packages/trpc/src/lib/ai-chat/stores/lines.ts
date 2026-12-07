import type { ChatProductOptions } from "@workspace/drizzle/schema";

// Pure helpers shared by the checkout tool, the prompt and the tests: turning
// the visitor's choices into a store line and explaining what is missing.

export type CheckoutItemInput = {
  productId?: string;
  name?: string;
  quantity: number;
  variantId?: string;
  priceVariantId?: string;
  modifiers?: { groupId: string; modifierIds: string[] }[];
};

export type ResolvedLine = {
  productId: string;
  name: string;
  quantity: number;
  unitCents: number | null;
  variantId?: string;
  priceVariantId?: string;
  modifierGroups?: { id: string; modifiers: { id: string }[] }[];
};

type ProductLike = { id: string; name: string; priceCents: number | null; options: ChatProductOptions };

const money = (cents: number | null) => (cents == null ? "" : ` $${(cents / 100).toFixed(2)}`);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Variant by id, else by its title / option words ("large", "blue / m"). */
const findVariant = (variants: NonNullable<ChatProductOptions["variants"]>, wanted: string) => {
  const w = norm(wanted);
  return (
    variants.find((v) => v.id === wanted) ??
    variants.find((v) => norm(v.title) === w) ??
    variants.find((v) => Object.values(v.selectedOptions ?? {}).map(norm).join(" ") === w) ??
    variants.find((v) => norm(v.title).includes(w) && w.length > 1)
  );
};

/** Validate one item against the product's options. Errors are plain English the assistant can relay. */
export function resolveLine(product: ProductLike, item: CheckoutItemInput): { ok: true; line: ResolvedLine } | { ok: false; error: string } {
  const o = product.options ?? {};
  const quantity = Math.max(1, Math.min(99, Math.round(item.quantity || 1)));
  const line: ResolvedLine = { productId: product.id, name: product.name, quantity, unitCents: product.priceCents };

  if (o.variants?.length) {
    const live = o.variants.filter((v) => v.available);
    const pool = live.length ? live : o.variants;
    let v = item.variantId ? findVariant(pool, item.variantId) : undefined;
    if (!v && pool.length === 1) v = pool[0];
    if (!v) {
      const list = pool.slice(0, 12).map((x) => `${x.title}${money(x.priceCents)} (variantId ${x.id})`).join("; ");
      return { ok: false, error: `${product.name} needs a variant. Ask the visitor to choose, then pass variantId. Options: ${list}` };
    }
    line.variantId = v.id;
    line.unitCents = v.priceCents ?? line.unitCents;
  }

  if (o.priceVariants?.length) {
    let pv = item.priceVariantId ? o.priceVariants.find((x) => x.id === item.priceVariantId || norm(x.name) === norm(item.priceVariantId!)) : undefined;
    if (!pv && o.priceVariants.length === 1) pv = o.priceVariants[0];
    if (!pv) {
      const list = o.priceVariants.map((x) => `${x.name}${money(x.priceCents)} (priceVariantId ${x.id})`).join("; ");
      return { ok: false, error: `${product.name} comes in sizes. Ask which one, then pass priceVariantId. Options: ${list}` };
    }
    line.priceVariantId = pv.id;
    line.unitCents = pv.priceCents ?? line.unitCents;
  }

  if (o.modifierGroups?.length) {
    const groups: { id: string; modifiers: { id: string }[] }[] = [];
    let extraCents = 0;
    for (const g of o.modifierGroups) {
      const given = item.modifiers?.find((m) => m.groupId === g.id || norm(m.groupId) === norm(g.name));
      const picks = (given?.modifierIds ?? []).map((id) => g.modifiers.find((m) => m.id === id || norm(m.name) === norm(id)));
      const unknown = (given?.modifierIds ?? []).filter((_, i) => !picks[i]);
      if (unknown.length) {
        return { ok: false, error: `${g.name}: "${unknown.join('", "')}" isn't an option. Choices: ${g.modifiers.map((m) => `${m.name} (id ${m.id})`).join(", ")}` };
      }
      const chosen = picks.filter((p): p is NonNullable<typeof p> => !!p);
      if (chosen.length < g.min || (g.max > 0 && chosen.length > g.max)) {
        const need = g.min === g.max ? `exactly ${g.min}` : g.max > 0 ? `${g.min} to ${g.max}` : `at least ${g.min}`;
        const sofar = chosen.length
          ? ` So far ${chosen.length}: ${Object.entries(chosen.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.name]: (acc[m.name] ?? 0) + 1 }), {})).map(([n, c]) => `${c} ${n}`).join(", ")}.`
          : "";
        return { ok: false, error: `${product.name}: pick ${need} for ${g.name}.${sofar} Choices: ${g.modifiers.map((m) => m.name + (m.surchargeCents ? ` (+$${(m.surchargeCents / 100).toFixed(2)})` : "")).join(", ")}` };
      }
      if (chosen.length) {
        groups.push({ id: g.id, modifiers: chosen.map((m) => ({ id: m.id })) });
        extraCents += chosen.reduce((n, m) => n + m.surchargeCents, 0);
      }
    }
    if (groups.length) line.modifierGroups = groups;
    if (line.unitCents != null) line.unitCents += extraCents;
  }

  return { ok: true, line };
}

/** One compact line about a product's choices, for the model (≤ 600 chars). */
export function describeOptions(o: ChatProductOptions | null | undefined): string {
  if (!o) return "";
  const parts: string[] = [];
  if (o.variants?.length) parts.push(`variants: ${o.variants.slice(0, 12).map((v) => `${v.title}${money(v.priceCents)} [variantId ${v.id}]${v.available ? "" : " (sold out)"}`).join("; ")}`);
  if (o.priceVariants?.length) parts.push(`sizes: ${o.priceVariants.map((v) => `${v.name}${money(v.priceCents)} [priceVariantId ${v.id}]`).join("; ")}`);
  for (const g of o.modifierGroups ?? []) {
    const rule = g.min === g.max && g.min > 0 ? `pick exactly ${g.min}` : g.max > 0 ? `pick ${g.min}-${g.max}` : g.min > 0 ? `pick at least ${g.min}` : "optional";
    parts.push(`${g.name} (${rule}, groupId ${g.id}): ${g.modifiers.slice(0, 24).map((m) => `${m.name}${m.surchargeCents ? ` +$${(m.surchargeCents / 100).toFixed(2)}` : ""} [${m.id}]`).join(", ")}`);
  }
  const text = parts.join(" · ");
  return text.length > 600 ? text.slice(0, 597) + "…" : text;
}

/** Dollars-as-string ("14.99") or number → cents; null when not a number. */
export const toCentsLoose = (value: unknown): number | null => {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
