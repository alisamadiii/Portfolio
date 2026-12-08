// Word and two-word phrase frequency for review text.

// Common English filler words, plus review boilerplate.
const STOP = new Set(
  `a about above after again against all also am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each even every few for from further get got had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself just let's like made make me more most much my myself no nor not now of off on once one only or other ought our ours ourselves out over own really said same she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too under until up us very was wasn't way we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's will with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves im ive dont didnt cant wont thats theyre youre also always get go going went come came back again still well even ever lot lots definitely highly would recommend recommended`.split(
    /\s+/
  )
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length > 1 && !/^\d+$/.test(w));
}

export type Freq = { term: string; count: number };

export function topWords(texts: string[], limit = 60): Freq[] {
  const m = new Map<string, number>();
  for (const t of texts) for (const w of tokenize(t)) if (!STOP.has(w)) m.set(w, (m.get(w) ?? 0) + 1);
  return [...m].map(([term, count]) => ({ term, count })).sort((a, b) => b.count - a.count || a.term.localeCompare(b.term)).slice(0, limit);
}

/** Two-word phrases where neither word is filler. */
export function topPhrases(texts: string[], limit = 30): Freq[] {
  const m = new Map<string, number>();
  for (const t of texts) {
    const w = tokenize(t);
    for (let i = 0; i < w.length - 1; i++) {
      if (STOP.has(w[i]!) || STOP.has(w[i + 1]!)) continue;
      const k = `${w[i]} ${w[i + 1]}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  }
  return [...m]
    .map(([term, count]) => ({ term, count }))
    .filter((f) => f.count > 1)
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, limit);
}
