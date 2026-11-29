// Docs tree for /docs, the guide sidebar, prev/next and search.
// A guide's group is its folder in src/content/docs; add a folder here only to set its label, blurb or position.
import { getCollection, type CollectionEntry } from "astro:content";

export type Doc = CollectionEntry<"docs">;

export const GROUPS: Record<string, { label: string; sub: string; icon: string }> = {
  "client-hub": { label: "Client Hub", sub: "Your dashboard to edit your site, see your leads, reviews and orders.", icon: "apps" },
  "how-we-work": { label: "How we work", sub: "What happens from the first call to launch day.", icon: "steps" },
  ownership: { label: "Ownership", sub: "What you own, where it lives, and how to take it with you.", icon: "key" },
};
const ORDER = Object.keys(GROUPS);

export const docIcons: Record<string, string> = {
  start: "M5 12h14M13 6l6 6-6 6",
  ai: "M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8z",
  apps: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  leads: "M3 5h18v14H3zM3.5 6.5l8.5 6 8.5-6",
  star: "M12 2.5l2.9 6.1 6.6.7-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.7z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  bag: "M5 8h14l-1.2 12H6.2L5 8zM9 8V6.5a3 3 0 0 1 6 0V8",
  pulse: "M3 12h4l3-8 4 16 3-8h4",
  steps: "M4 6h16M4 12h10M4 18h6",
  key: "M15 7a4 4 0 1 1-3.9 5H3v3h3v-3h2",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
};

export const docHref = (d: Doc) => `/docs/${d.id}`;
export const docGroup = (d: Doc) => d.id.split("/")[0];
export const groupLabel = (g: string) => GROUPS[g]?.label ?? g.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export type DocsGroup = { id: string; label: string; sub: string; icon: string; sections: { label: string; docs: Doc[] }[]; docs: Doc[] };

/** Groups in display order; each group's guides sorted by `order`, split into its `section`s (unlabelled first). */
export async function getDocsTree(): Promise<DocsGroup[]> {
  const entries = await getCollection("docs", ({ data }) => !data.draft);
  const byGroup = new Map<string, Doc[]>();
  for (const e of entries) byGroup.set(docGroup(e), [...(byGroup.get(docGroup(e)) ?? []), e]);
  const rank = (g: string) => (ORDER.includes(g) ? ORDER.indexOf(g) : 99);
  return [...byGroup.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((id) => {
      const docs = byGroup.get(id)!.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
      const sections: { label: string; docs: Doc[] }[] = [];
      for (const d of docs) {
        const label = d.data.section ?? "";
        const sec = sections.find((s) => s.label === label) ?? sections[sections.push({ label, docs: [] }) - 1];
        sec.docs.push(d);
      }
      sections.sort((a, b) => Number(!!a.label) - Number(!!b.label));
      const meta = GROUPS[id];
      return { id, label: groupLabel(id), sub: meta?.sub ?? "", icon: meta?.icon ?? "start", sections, docs: sections.flatMap((s) => s.docs) };
    });
}

/** Every guide in sidebar order (prev/next, search). */
export const getDocsFlat = async () => (await getDocsTree()).flatMap((g) => g.docs);
