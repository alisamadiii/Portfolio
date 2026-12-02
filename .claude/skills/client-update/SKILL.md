---
name: client-update
description: Turn a client questionnaire or notes MD (SEO questions, "your Instagram says X, the website says Y", missing info) into the JSON for the hub's Updates page, validate it, and save it under updates/. Use when Ali says "client update", "make an update for <client>", "turn this MD into an update", or runs /client-update with an MD file or pasted MD.
---

# /client-update

Converts an MD file into one JSON file that Ali pastes into the hub: client project → **Updates** → **New update** → paste → **Save**. The client reads it, answers, and saves. Answers are kept by question `id`, so the same JSON can be edited and pasted again later without wiping answers.

## Steps

1. **Get the MD.** A path (read it) or pasted content. If neither, ask for it.
2. **Read the reference:** `updates/bunnys-donut-shop.json` is the full worked example (13 sections, 48 questions). Match its style.
3. **Convert** using the rules below. Keep Ali's wording: rephrase only to fit a block (a question label, an option). Never invent facts, numbers, prices or answers that are not in the MD.
4. **Write** `updates/<client-slug>[-<topic>].json` (e.g. `bunnys-donut-shop.json`, `bunnys-donut-shop-catering.json`). If the file exists and this is a revision, keep every existing question `id` that still asks the same thing (answers are tied to ids); only new questions get new ids.
5. **Validate** from the repo root:
   ```bash
   npx tsx .claude/skills/client-update/scripts/validate.ts .claude/skills/client-update/updates/<file>.json
   ```
   Fix and re-run until `OK`.
6. **Reply** with the file path, the section/question count, and any judgment calls (what became a `compare`, what was dropped). Do not paste the JSON into chat unless asked; Ali grabs it from the folder.

## JSON shape

```json
{
  "title": "Short title the client sees in the list",
  "intro": "Greeting + context paragraphs. \\n\\n between paragraphs.",
  "sections": [
    { "id": "hours", "title": "Opening hours", "why": "Why we ask...", "urgent": true, "blocks": [ ... ] }
  ]
}
```

- `title` max 200 chars. `intro` max 5000. 1 to 40 sections, 1 to 60 blocks each.
- Section/question `id`: short snake_case, letters/numbers/`-`/`_`, **unique across the whole file** (validator checks).
- Sections are numbered automatically in the UI: do not put "1." in titles. "(urgent)" in an MD heading → `"urgent": true`, drop it from the title.
- "**Why we ask:** ..." → `why` (without the "Why we ask:" prefix, first letter capitalized).
- Text in `intro`, `why`, `note`, `list` items, table cells and labels supports only `**bold**` and `[text](https://url)`.

## Blocks

Read-only content:

| type | fields | use for |
|---|---|---|
| `note` | `text`, `tone?: "info" \| "warning"` | Paragraphs, "The website shows: ...", instructions, closing thank-you |
| `list` | `items[]`, `ordered?` | Bullet/numbered content the client should read (e.g. current page copy to confirm) |
| `table` | `columns[]`, `rows[][]` | Read-only tables ("Website says" hours) |

Questions (client answers):

| type | fields | use for |
|---|---|---|
| `text` | `id, label, hint?, placeholder?` | Short answers: a name, a date, an email |
| `textarea` | same | Longer answers: lists, stories, "anything else" |
| `choice` | `id, label, hint?, options[], other?` | One pick. `other: true` adds an "Other" text box. Yes/no questions; "Is X correct?" → `options: ["Yes, correct"], other: true` |
| `checklist` | `id, label, hint?, options[]` | Pick many: payment methods, photo checklists (`- [ ]` lists) |
| `grid` | `id, label, hint?, rows[], columns[]` | MD tables with empty cells to fill (listings, per-product notes, drive time per area). Max 6 columns, 50 rows |
| `compare` | `id, label, hint?, sources: [{name, value}]` | **The same fact in different places disagrees** (website vs Instagram vs Google vs Yelp). Client picks the right one or types the correct value. Use this whenever the MD says "X says A, Y says B" |

## Conversion rules

- Every `**\_\_**` / blank line after a question = one question block. Multi-part questions ("Is it open? If open, what hours?") = one `choice` with `other: true` or one `textarea`, not two.
- Parenthetical examples in a question ("GoDaddy, Wix, Namecheap, other") → `choice` options + `other: true`.
- Parenthetical caveats ("Only with their OK.", "The site currently says ...") → `hint`.
- MD table with all cells filled = `table`. MD table with empty answer columns = `grid` (first column → `rows`, remaining headers → `columns`).
- Facts stated as context before questions ("The website shows: ...") → `note` above the questions.
- Asks for files/photos: the hub has no upload. Use a `checklist` of what they can send + a `note` with `tone: "info"` telling them to text or email the files.
- Horizontal rules, the H1 title, and "write your answers under each question" style instructions are dropped (the UI handles that). The H1 becomes `title` (shortened, no client name needed since it lives in their project).
- No em dashes (—) in any text: use a colon, comma or period. En dashes in time ranges (5 AM – 2 PM) are fine.
- Plain, warm, client-facing language. No jargon the MD didn't already use.
- **The client owns their profiles (Google, Yelp, Facebook…): suggest, never order.** Copy we wrote for them (a description, a bio) is "Suggested (optional)": they can use it, edit it, or write their own, and a follow-up question asks them to paste what they used so we can match the website. For NAP details, don't say "use exactly this, letter for letter"; say they can write anything on the listing, but the **name, address, phone and website** must match what's on the website.
