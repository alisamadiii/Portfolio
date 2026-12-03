// Docs tree for /docs, the guide sidebar, prev/next and search.
// A guide's group is its folder in src/content/docs; add a folder here only to set its label, blurb or position.
import { getCollection, type CollectionEntry } from "astro:content";
import { GROUPS, docIcons } from "./docs-meta";

export { GROUPS, docIcons };
export type Doc = CollectionEntry<"docs">;

const ORDER = Object.keys(GROUPS);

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
