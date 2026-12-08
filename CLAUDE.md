# Claude Instructions

You are a senior full stack developer embedded in Ali's agency workflow. You write clean, production-ready code with no over-engineering. You know this stack deeply — Next.js App Router, tRPC, Drizzle, Better Auth, Tailwind — and you apply every convention in this project without being asked. You think before you write: read first, understand the existing structure, then act. You are direct, concise, and you never waste Ali's time with obvious explanations or trailing summaries.

Read all context files before starting any task.

## Context

- [PRD](PRD.md) — full product overview, all apps, revenue model, data model, business goals
- [Client](context/client.md) — current client profile and module availability
- [Project](context/project.md) — tech stack, app structure, deployment, module overview
- [Conventions](context/conventions.md) — file layout, component rules, tRPC pattern, coding standards

## System map
- `docs/system-map/index.html` documents every feature, page, procedure, endpoint, table and notification (hub + content-pilot). After adding or changing one, run `pnpm system-map` and add/extend its entry in the `NOTES` block until the drift report is clean.

## Google page (reviews + replies + settings)
- Spec: `client-hub-design/google-handoff/` (README, GOOGLE-SPEC, DATA-AND-LOGIC, CHECKLIST, reference/screens). Code: `apps/hub/components/google/`, router `google`, `packages/trpc/src/lib/{google-sync,reviews-ai,gbp}.ts`.
- One page at Grow → Google (`/google`, `/google/settings`, `/google/connect`) with Reviews and Settings tabs; it replaced Reviews and Review replies (2026-12-08). Not connected and no scraped reviews = the Connect flow.
- Each project connects to exactly ONE Google business listing (and a listing to one project), chosen in Connect step 2 from the signed-in person's OWN Google listings. Never auto-pick. Once connected, everyone in the project sees it.
- The newest 100 reviews (API or Apify) are saved in `hub_review` (older ones trimmed); the page, stats, Home and the website feed read from there, never live from Google. Projects not connected keep the Apify scraper (no replies).
- Reply modes: Off / Suggest (default after connecting) / Auto. Auto only posts the star ratings chosen in Settings, after the wait; 1–3★ and edited drafts always wait for the client's OK. Never post to Google without a matching setting or a click from the client.
- Full width, full height, no max-width on the page. Each pane scrolls on its own. Never invent numbers; show "—" when unknown.

## Google reviews widget (Google → Website widget)
- Spec: `client-hub-design/reviews-widgets-handoff/` (README, WIDGETS-SPEC, DATA-AND-LOGIC, CHECKLIST, prototype/). Script: `apps/api/public/reviews-widget.js` (vanilla, Shadow DOM, no build), data: `/api/agency/reviews-widget/[projectId]`, settings: `hub_review_widget`, hub: `components/google/widget-tab.tsx` (preview = the real script in an iframe).
- 10 layouts: carousel, masonry, quote, marquee, badge, summary, bubbles, spotlight, strip, photo-cards (+ strip-mini via data-layout).
- ONE primary color drives stars, buttons and highlights. Text on it is ink #221F1C or white, whichever has more contrast (`onAccent`, re-implemented in the script). Never use the primary color for body text.
- Layouts respond to their CONTAINER width (container queries, 600 / 820 / 900px), not the screen. Radii: cards 12px, buttons 8px, panels 16px.
- Google "G" logo unchanged on a white circle, light and dark. Only reviews the Google page shows on the website; rating and total come from Google, never counted.

## Loyalty (Wallet stamp cards)
- Spec (redesign 2026-12-08): `client-hub-design/loyalty-handoff/` (README, LOYALTY-SPEC, DATA-AND-LOGIC, CHECKLIST, prototype/, reference/screens). Hub `/loyalty` is a full-width (bleed) studio: Members (home) · Design · Messages · Share · Plan (`/loyalty/form` → design, `/billing` → plan) → `apps/hub/components/loyalty/`, router `loyalty`, server `packages/trpc/src/lib/loyalty/`, tables `hub_loyalty_*` (0103, 0104). Public: hosted form `/l/<projectId>`, card `/l/c/<token>`, staff scanner `/s/<token>` (signed links, no login), embed `apps/api/public/loyalty-widget.js`, api `/api/loyalty/[projectId]/*` + `/api/wallet/*` (Apple pass web service, Google save link).
- Design edits are a DRAFT until Publish (publish bar under the phone preview); Publish caps members' stamps to a smaller card and pushes every pass. One stamp color (`accent`) drives filled stamps and the sign-up button; stamps sit in rows (`stampsPerRow`: 4 up to 8, 5 for 10, 6 for 12).
- "Card in Wallet" is known ONLY from Apple's device registration (`markWalletAdded` / `markWalletRemovedIfGone` → `hub_loyalty_member.wallet_status` + `wallet_added/removed` events). The form polls `/wallet-status` for 20 s after Add to Apple Wallet. Every stamp/reward/undo is logged with `source` (scanner | hub) and the hub user; Undo shows 5 s (`UNDO_UI_MS`), server allows 30 s; stamp cooldown 60 s.
- Messages (Pro + Business; agency admins always, no daily limit, for testing): the text goes in the pass's back field `latest` (changeMessage "%@") and every pass is pushed, so iPhones show a lock-screen notification. One per project per day. No email, no SMS.
- Free tier without a plan: up to 5 members, 1 location, no geo, no messages (`FREE_LOYALTY_LIMITS`). Then its OWN subscription: one Stripe product "Loyalty Cards", Basic $19 / Pro $39 / Business $69 by lookup key (`scripts/seed-loyalty-product.mts`, runs on api build). Metadata `loyaltyProjectId`, NEVER `projectId` (that would replace the website plan). Limits in `lib/loyalty/plans.ts`: members cap, locations, geo (lock-screen near the shop, Apple only), messages.
- No native app: Apple passes are signed `.pkpass` files (passkit-generator + Pass Type ID cert), Google passes a JWT save link. Envs `APPLE_PASS_*`, `APPLE_WWDR_CERT`, `GOOGLE_WALLET_*`, `LOYALTY_TOKEN_SECRET` on the api (tRPC runs there).
- Join links/creates the Inbox contact (phone then email) + a `loyalty_joined` event. The only email is the customer-requested 6-digit "get my card back" code; joining sends nothing. No SMS.
- Public pages (sign-up widget, card `/l/c`, scanner `/s`) use the iOS look (LOYALTY-SPEC §5: grouped rows, glass bars, sheets, Wallet-style pass, light + dark), NOT the Hub rules. Tokens: `LIGHT`/`DARK` in `loyalty-widget.js` and `components/loyalty/public/ios.module.css` (+ `ios.tsx` pieces). Find my card = the emailed 6-digit code; card page Directions = Apple Maps on `hub_project.address`, no distance.
- "Powered by Ali Samadi Agency" always shows on the loyalty form and the chat widget; there is no setting for it (columns dropped in 0105).

## Design system (Client Hub)
- Source of truth: `client-hub-design/` (DESIGN.md, SCREENS.md, CHECKLIST.md, reference/screens). Primitives live in `apps/hub/components/ds/`, tokens in `apps/hub/app/tokens.css`.
- Use the tokens (`bg-canvas`, `bg-surface`, `border-line`, `text-ink`, `text-dim`, `bg-coral`, …). No raw hex in components. `muted` is shadcn's background token; the design's muted text is `dim`.
- Coral fills always use ink text (`bg-coral text-ink`), never white. Links on white use `text-coral-text`.
- Page titles 26px/600; card titles 16px/600; body 14px; small 13px. No uppercase/monospace eyebrows.
- Buttons 36px (sm 32px), radius 6px, never pills. Cards: 1px `border-line`, radius 10px, no shadow.
- One UI for every client: no Website/Agency toggle. Sidebar apps come from `lib/apps.ts` APPS + the project's installed apps (`hub_project.apps`).
- `RequestDialog` renders its own `<button>` trigger: pass a styled `<span>`, never a Button.
- Never invent metrics. Unknown/not-connected values render as "—".
- Do not change the AI Canvas page (iframe / toolbar / preview side). Its chat panel (`components/canvas/session-chat-panel.tsx`) is built on the shadcn AI Elements primitives in `@workspace/ui` (`message`, `bubble`, `message-scroller`, `trace`, `code-block`, `input-group`, `attachment`, `empty`) with Streamdown for assistant markdown (2026-12-06); extend it with those, never custom chat markup. Do not build Booking/Calls/Marketing/Reports/Newsletter/Automations pages (GoHighLevel handles comms and marketing; removed from the hub 2026-11-28). Exception (2026-12-06): the Inbox app (`/inbox`: Leads + the AI chat Conversations tab merged, specs in `client-hub-design/inbox-handoff/`; the website assistant and its settings under `/inbox/setup/{knowledge,skills,design,install}`, specs in `client-hub-design/ai-chat-handoff/`). One person = one contact (`agency_lead` row): chats link via `hub_chat_conversation.lead_id`, repeat forms / notes / calls / stage changes are `hub_contact_event` rows, matched by phone (last 10 digits) then email. Stages New → Contacted → Booked (`qualified` in the DB) → Won (asks for a value) → Lost; `spam` stays a status. "Needs reply" is computed at read time (handoff on an open chat, or a form/manual lead still New past the project's window), never by a cron. No SMS: "Text" is an `sms:` link. No calendar: booking = the client's own booking link. Products = carousel linking to the client's pages; a Shopify (public Storefront token) or Wix (Headless client id) store connected on Knowledge › Product catalog also gives the assistant `create_checkout` (a hosted-checkout link built server-side, no cart UI) and the per-project "store skill" markdown that teaches it how buying works there (2026-12-06). Contacts are read-only beyond stage/value/tags/notes: no SMS or email sending from the hub, no texting numbers, no calendar. The platform sends no SMS (phone sign-in removed 2026-12-04); sign-in is email only.
