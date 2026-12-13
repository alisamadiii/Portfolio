# SCREENS — owner app
Screens: `reference/screens/01-login.png`, `02-business.png`, `03-loyalty.png`, `04-no-plan.png` (each shows Liquid Glass and Classic side by side; dark mode where shown).
Sample content: "Jordan", numbers, members, "Jax Auto Lab Detailing" (second site). Real data comes from the API.

## 1. Log in (no sign-up)
**Email screen**
- App logo 84 pt (`agency-logo`), title "Sign in to Client Hub" (30 bold), text "Use the email your agency set up for you. We'll send a 6-digit code." (17, secondary).
- Inset group, one row: `Email` label + text field (`.textContentType(.emailAddress)`, `.keyboardType(.emailAddress)`, no autocaps).
- **Send code** — main button, full width, 44.
- "No account? **Ask your agency**" (link opens mail to a@alisamadii.com / tel).
- Footer: small logo 16 + "by Ali Samadi Agency" (12, tertiary).
- Errors inline under the group: "We don't know this email. Ask your agency to add you." / "Too many tries. Wait a minute."

**Code screen**
- Back (glass circle / "‹ Back" in accentInk).
- "Enter the code" + "We sent it to **email**".
- 6 boxes 46×58 (radius 14 glass / 10 classic), the active box has a 2 pt accent ring. One hidden `TextField` with `.textContentType(.oneTimeCode)` drives them (autofill from Mail works).
- "Resend code in 0:42" → becomes a link at 0.
- Card row: Face ID tile + "Use Face ID next time / Opens the app without a code." + switch (on by default).
- Auto-submits on the 6th digit. Wrong code: boxes shake (see MOTION), clear, "That code didn't work."

## 2. Root
`TabView` with **Business**, **Loyalty**, and **Scan**:
- iOS 26: floating glass tab bar; Scan is the separate glass circle on the right (`Tab(value: .scan, role: .search)`). Tapping Scan presents the scanner full screen and returns to the previous tab.
- iOS 17–18: standard tab bar, Scan is the third item (same behavior).
- No plan → Scan is hidden (iOS 26 circle removed / 3rd tab removed).

## 3. Business tab
- Top bar (not a nav title): **project chip** left (logo 26 + short name + chevron; glass capsule on 26, plain on Classic) → `Menu` listing the owner's sites (✓ current, name, domain) + footer "Need another site added? Ask your agency." Right: avatar (initials) → account sheet (name, email, Face ID switch, Sign out).
- Large title "Business", subtitle greeting ("Good morning, Jordan").
- **Shop card** (cell bg, radius 20 glass / 12 classic, padding 18): logo 56, name (19 bold, 2 lines max), "★ 5.0 · 196 Google reviews" (secondary; rating bold) · "Your Google review link" (15 semibold) + "Send it after a visit. More reviews, higher on Maps." · 3 small buttons (34): **Share** (primary) · **QR** (shows a full-screen QR card the customer can scan) · **Copy** (toast "Link copied").
- **Links** group (header "Links"): Google reviews (G tile; "Read and reply in the Hub") · Your website (globe, blue) · Google Business Profile (pin, green) · Client Hub (logo; "Everything else, on the web"). All open Safari (`openURL`) with an ↗ icon.
- **Your account** group: Plan (value) · Website "● Online" (green) / "● Down since 9:12" (red) · Contact support (chevron → mail/phone action sheet).

## 4. Loyalty tab (has plan)
- Top bar: project chip · QR button (shows the sign-up QR full screen so a customer can join at the counter).
- Large title "Loyalty", subtitle "8 stamps = A free oil change".
- **Scan a card** — main button 44, full width (also reachable from the Scan tab).
- Stats row: 3 tiles (radius 16 glass / 12 classic): Stamps today · Rewards (today) · New members (today). "—" when unknown.
- Segmented control: **All 6 · Reward ready 1 · Close 1** (glass capsule track on 26, system segmented on Classic).
- Members inset list: avatar 36 · name · 8 mini dots (8 pt, stamp color filled) + "7/8", or green "Reward ready" pill · chevron. Pull to refresh. Search via `.searchable` (name, phone, code).
- Row → **Member screen**.

## 5. Scan → card found
- Full-screen camera (dark), corner frame 200 pt; top: close (glass circle ✕ / "Done") and "Type code" (glass capsule / text).
- On detect: haptic `.success`-light, frame snaps to the code, then the **result sheet**:
  - iOS 26: floating inset sheet (8 pt margins, radius 34); Classic: standard bottom sheet.
  - "✓ Card found" (green) · avatar 50 + name (22 bold) + "Last visit 1 day ago" · stamp card (pass color, "7 of 8 stamps · 1 to go", stamps 34) · **Add a stamp** (main, 44) · "Not Maria? Scan again" (link).
  - After Add: the new stamp pops in; sheet shows "Stamp added" + Undo (5 s) and "Scan next" — then auto-returns to scanning after 2 s if untouched.
  - If the card becomes full: "Reward ready" state → **Give reward** (main) · "Later".
- "Type code": alert with a text field (10 chars) → same sheet.

## 6. Member screen
- Back (glass circle / "‹ Loyalty" in accentInk) · more (⋯: Remove last stamp, Open in Inbox (Hub), Call, Email).
- Avatar 76 · name (26 bold) · "Member since Nov 29 · In Apple Wallet".
- Pass card (width – 32): logo, "STAMPS 7/8", stamps 4 per row, REWARD / MEMBER fields.
- "1 more visit to A free oil change" (secondary, centered).
- Row: **Add a stamp** (main 44, fills) + **Undo** (small 34; enabled for 5 s after an action, otherwise hidden).
- Group: Phone (tap to call, link color) · Email · Rewards used.

## 7. Loyalty tab — no plan
- Project chip only.
- Hero: two passes stacked (back one rotated −5°, 50% opacity, blue-gray; front rotated 2°), 300 pt.
- "Bring customers back" (28 bold) + "A stamp card your customers keep in Apple Wallet. Every visit counts."
- Group of 3 rows (icon tile + title + subtitle): In Apple Wallet / Stamp in one tap / Shows up near your shop (Pro).
- "Plans from $19/month. Cancel anytime." (13) · **See plans ↗** (main 44, full width) · "Ask your agency" (link).
- See plans opens `https://hub…/loyalty/plan` in Safari. **Show the external link only on the US App Store storefront**; elsewhere hide price + See plans and show only "Ask your agency" (see DATA-AND-API §6).

## 8. Show join QR (owner turns the phone to the customer) — `05-join-qr.png`
Opened from the QR button on the Loyalty tab, or long-press the app icon → **Show join QR** (UIApplicationShortcutItem; also "Scan a card", "Members").
- Full screen in the **business card color** (Jax #1F4D3A) with a soft top glow; all text white.
- Top: close (glass circle ✕ on 26 / "Done" on Classic) · chip "☀ Full brightness".
- Logo 56 · "Join our rewards" (30 bold) · "Collect 8 stamps, get a free oil change" (16, 82%).
- White card radius 28: QR of the sign-up link (square modules, ~216 pt, quiet zone kept) + "Point your camera here".
- Bottom: **Text me the link** (glass capsule on 26 / white-16% rounded rect on Classic) · the short link in 12 pt.
- While open: `UIScreen.main.brightness = 1.0` (restore the old value on close/background), `isIdleTimerDisabled = true`.
- **Live "joined":** the screen listens for new sign-ups for this program (SSE/websocket or 2 s polling on `GET …/loyalty/signups?since=`). When one arrives: QR card swaps to a success card — stamp-color check (pop), "{First name} joined", "Their card is ready. Add the first stamp now?", **Add first stamp** (main 44), ring "Back to the QR in 5 s". Small confetti below the card, haptic `.success`. After 5 s (or tap) it returns to the QR.
- **Join session (2026-12-12):** the QR and the texted link carry `?s=<uuid>` (made on this screen, new after every join); the caption under the QR shows the clean link. The sign-up page sends it back with the form, and the screen polls `ownerApp.loyalty.signups` with that `session`, so it only reacts to the customer who used ITS link (not to a sign-up from the website or another phone). A customer who already had a card comes back with `existed`: "{First name} already has a card", **Add a stamp**. "Add them myself" never trips this screen.
- **Text me the link** → sheet "Text the link": Phone row (`.telephoneNumber`), footnote "We send one text with the sign-up link. Nothing else.", **Send link**. Server sends the SMS (`POST …/loyalty/send-link { phone }`, rate-limited); keep no marketing consent from this.

## Dark mode
All screens support dark: bg #000, cells #1C1C1E, glass dark tint. Pass and stamp colors don't change.

## Dynamic Type
Everything uses text styles; large sizes wrap (shop name, member names). Stats tiles become 1 column at accessibility sizes. Main buttons grow in height with text (min 44).
