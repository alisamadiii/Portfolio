# DATA-AND-API — owner app
Same backend as the Client Hub (Next.js API). All calls `Authorization: Bearer <session>`.

## 1. Auth (email code, no sign-up)
- `POST /api/app/auth/start { email }` → 204 (always, to avoid account probing). Sends a 6-digit code, valid 10 min, 5 tries.
- `POST /api/app/auth/verify { email, code, deviceName }` → `{ session, refreshToken, user }`.
- Store tokens in **Keychain** (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`). If "Use Face ID" is on, protect the refresh token with `LAContext` (`.biometryCurrentSet`) and ask for Face ID on cold start.
- `POST /api/app/auth/refresh`, `POST /api/app/auth/logout`.
- Only users with role owner/staff on at least one project can log in; the email must already exist in the Hub.

## 2. Projects
- `GET /api/app/projects` → `[{ id, name, shortName, domain, logoUrl, plan, websiteStatus: 'online'|'down', downSince? }]`. Remember the last selected project (UserDefaults).

## 3. Business tab
- `GET /api/app/projects/:id/business` → `{ rating, reviewCount, reviewLink, mapsUrl, websiteUrl, hubUrl, plan: { name } }`. Rating/count from the Google connection; "—" if not connected (then hide the review link card and show "Connect Google in the Hub").
- QR for the review link is generated on device (`CIQRCodeGenerator`), square modules.

## 4. Loyalty
- `GET /api/app/projects/:id/loyalty` → `{ hasPlan, program: { stampsToFill, reward, cardColor, stampColor, logoUrl, signupUrl }, today: { stamps, rewards, newMembers } }`.
- `GET …/loyalty/members?filter=all|ready|close&q=&cursor=` → `[{ id, name, phone?, email, stamps, rewardsUsed, lastVisitAt, walletStatus }]`.
- `GET …/loyalty/members/:id`.
- `GET …/loyalty/lookup?code=QY9LSJQ9RF` → member (from a scan or typed code). Unknown → "We couldn't find that card."
- `POST …/loyalty/members/:id/stamp` → `{ member, eventId }` · `POST …/loyalty/members/:id/reward` → `{ member, eventId }` · `POST …/loyalty/events/:eventId/undo` (valid 5 s after the action, server enforces).
- Server rate-limits 1 stamp / member / 60 s → show "Already stamped a minute ago." The server also pushes the Wallet pass update (see `design/loyalty-handoff/DATA-AND-LOGIC.md` §4).
- Optimistic UI: show the new stamp immediately; roll back with an error toast if the call fails.

- `GET …/loyalty/signups?since=<iso>` (or SSE `…/loyalty/signups/stream`) → new members, for the Join QR screen.
- Built as `ownerApp.loyalty.signups { since, session? }` (2026-12-12): with `session` (the `?s=` of the Join QR link, stored on the member as `join_session` by the hosted sign-up page only) it returns that customer, `existed: true` when the card is older than 2 minutes; without it, everyone who joined since `since` (older builds). The join link is `app.alisamadii.com/<project slug>`, the card `…/<slug>/card/<token>`.
- `POST …/loyalty/send-link { phone }` → sends one SMS with the sign-up link (rate-limit 3/min per project).

## 5. Scanner
- Prefer VisionKit `DataScannerViewController` (`recognizedDataTypes: [.barcode(symbologies: [.qr])]`, `isHighlightingEnabled: false`) when `DataScannerViewController.isSupported && isAvailable`; else AVFoundation `AVCaptureMetadataOutput` with `.qr`.
- Pass QR payload = member code (e.g. `LOY-QY9LSJQ9RF`): strip the prefix, call lookup.
- Camera permission denied → screen with "Allow camera in Settings" (button opens `UIApplication.openSettingsURLString`) + Type code.
- `Info.plist`: `NSCameraUsageDescription` = "Scan your customers' loyalty cards to add stamps." `NSFaceIDUsageDescription` = "Open Client Hub without a code."

## 6. No plan + App Store rule
- `hasPlan == false` → no-plan screen; Scan hidden.
- Buying happens on the web. **US storefront**: Apple allows a button that links out to buy (`See plans` → Safari). Check `Storefront.current?.countryCode == "USA"` (StoreKit 2). **Other storefronts**: hide price + See plans; show only "Ask your agency" (no external purchase link). Re-check Apple's current guideline 3.1.1 / 3.1.3 before submitting.
- After purchase on the web, the app refreshes on foreground (`scenePhase == .active`) and shows the Loyalty tab.

## 7. Models (Swift)
```swift
struct Project: Identifiable, Codable { let id: String; let name: String; let shortName: String; let domain: String; let logoURL: URL?; let plan: String; let websiteStatus: String }
struct LoyaltyProgram: Codable { let stampsToFill: Int; let reward: String; let cardColor: String; let stampColor: String; let signupURL: URL }
struct Member: Identifiable, Codable { let id: String; let name: String; let phone: String?; let email: String; var stamps: Int; var rewardsUsed: Int; let lastVisitAt: Date?; let walletStatus: String }
```
