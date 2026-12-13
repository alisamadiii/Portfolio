# Client Hub for iPhone (owner app)

Native SwiftUI app for agency clients: sign in with the Client Hub email (6-digit code, Face ID next time), Business tab (Google review link, links, plan, website status), Loyalty tab (scan a card, stamp, undo, members, Join QR, add a member). Distributed through **TestFlight email invites only** (external group, Ali adds each client by hand): no public link, never the App Store.

- Spec: `design/` (README, SCREENS, MOTION-SPEC, DATA-AND-API, tokens.json, ICONS, CHECKLIST, reference screens). The handoff predates the code in a few places: see the "Owner app (iOS)" section in the repo `CLAUDE.md` for the mapping.
- Backend: `apps/api`. Auth = Better Auth email OTP + bearer (`packages/auth/src/auth.ts`). Data = tRPC at `/api/trpc` called directly (`ClientHub/API/APIClient.swift`); the `ownerApp` router (`packages/trpc/src/routers/owner-app.ts`) covers what the hub routers don't shape.
- Agency page that explains the app: `apps/alisamadii-astro-project/src/pages/app.astro` (`/app`). Its "Ask for an invite" buttons open an email to the agency; there is no join link on the site.

## Build

```sh
brew install xcodegen            # once
cd apps/client-hub-ios
xcodegen generate                # ClientHub.xcodeproj (not committed)
open ClientHub.xcodeproj
```

Config: `Config/Team.xcconfig` (team W45LTMQM77), `Config/Debug.xcconfig` → `http://localhost:3000` (run `pnpm dev` in `apps/api`), `Config/Release.xcconfig` → `https://api.alisamadii.com`. Bundle id `com.alisamadii.clienthub`, iOS 17+, iPhone only.

Command line (the simulators were created once with `xcrun simctl create`):

```sh
xcodebuild -project ClientHub.xcodeproj -scheme ClientHub -destination 'platform=iOS Simulator,name=iPhone 16 (18.6)' -derivedDataPath build CODE_SIGNING_ALLOWED=NO build   # Classic look
xcodebuild -project ClientHub.xcodeproj -scheme ClientHub -destination 'platform=iOS Simulator,name=iPhone 17 (26.0)' -derivedDataPath build CODE_SIGNING_ALLOWED=NO build   # Liquid Glass
xcrun simctl boot "iPhone 17 (26.0)"
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/ClientHub.app
xcrun simctl launch booted com.alisamadii.clienthub
xcrun simctl io booted screenshot design/verify/26-login.png
```

Debug builds accept a session token instead of the email code, for simulator runs (mint one in the `session` table or copy it from a signed-in device):

```sh
SIMCTL_CHILD_CLIENTHUB_DEBUG_TOKEN='<session token>' xcrun simctl launch booted com.alisamadii.clienthub
```

The simulator has no camera (Scan falls back to "Type code") and no AirDrop; test those on a device.

## Two looks

`if #available(iOS 26, *)` picks Liquid Glass (`.glassEffect`, `.glassProminent`, `Tab(role: .search)` for Scan) and iOS 17–18 get the Classic look (`Theme/AdaptiveStyles.swift`). Button shapes stay native per version: capsule on 26, rounded rect 12/8 on 17–18. Coral fills always carry ink text.

## TestFlight (manual, Ali)

1. App Store Connect → My Apps → New App: iOS, name "Client Hub", bundle `com.alisamadii.clienthub`, SKU `clienthub-ios`, team W45LTMQM77.
2. Xcode → Product › Archive (Release, automatic signing creates the Apple Distribution certificate) → Distribute App → TestFlight & App Store → Upload. `ITSAppUsesNonExemptEncryption = false` is already in Info.plist, so there is no export-compliance prompt.
3. TestFlight tab → External Testing → group "Clients" → add the build. The first external build goes through Beta App Review (test notes: "Sign in with a Client Hub email; the 6-digit code arrives by email. Ask a@alisamadii.com for a test account.").
4. Group → Testers → **+ › Add New Testers** → the client's Client Hub email (and each staff member's). Apple emails the invite. Keep **Public Link disabled**. External testers: up to 10,000 (internal testers are capped at 100 and must be users on the App Store Connect team, so clients are never internal).
5. Builds expire 90 days after upload: bump `CURRENT_PROJECT_VERSION` in `project.yml`, `xcodegen generate`, archive and upload again before that. Testers update from TestFlight automatically.
6. Final 1024 px app icon (full-bleed, no alpha, no rounded corners) replaces `ClientHub/Resources/Assets.xcassets/AppIcon.appiconset/icon.png` (the current one is the agency logo on coral).
