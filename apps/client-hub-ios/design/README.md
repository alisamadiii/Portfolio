# Client Hub — owner iOS app (handoff for Claude Code)

A small native app for business owners (agency clients). **Log in → 2 tabs: Business · Loyalty.**
Built from the Client Hub data (same accounts, same API). No sign-up in the app.

```
Login (email → 6-digit code → Face ID next time)
└── TabView
    ├── Business   project switcher · shop card + Google review link (Share/QR/Copy) · links · account
    └── Loyalty    Scan a card · today's numbers · members (filters) → member card (Add stamp / Undo)
                   no Loyalty plan → intro screen + "See plans" (opens Hub in Safari) / "Ask your agency"
    + Scan         camera → card found sheet → Add a stamp
    + Join QR      full-screen sign-up QR for the customer, live “joined”, text the link (QR button / long-press app icon)
```

## Two looks, one codebase
| | iOS 26+ (Liquid Glass) | iOS 17–18 (Classic) |
|---|---|---|
| Tab bar | system floating glass `TabView`; **Scan** as the separate circle (`Tab(role: .search)`) | system tab bar; Scan = 3rd tab |
| Buttons | **capsule** (`.glassProminent` / `.glass`) | **rounded rect** (`.borderedProminent` / `.bordered`, radius 12 main, 8 small) |
| Bar buttons | glass circles | plain text/icon in accent ink |
| Sheets | floating inset sheet (system) | standard sheet |
| Lists/cards | `insetGrouped`, opaque | same |
Decision (Dec 2026): button shapes stay native per version (capsule vs rounded rect) — do NOT unify.

## Files
| File | What |
|---|---|
| `SCREENS.md` | Every screen, both looks, all states. |
| `MOTION-SPEC.md` | Every animation as trigger → from → to → timing, haptics, Reduce Motion. |
| `DATA-AND-API.md` | Auth (email code + Face ID), endpoints, models, scan/stamp/undo rules, plan gating, the US external-link rule. |
| `tokens.json` | Colors (light/dark), type, sizes, radii, spacing. |
| `ICONS.md` | SF Symbol for every icon in the designs. |
| `SwiftUI/*.swift` | Reference code for the hard parts: adaptive glass vs classic styles, buttons, tab setup, pass card + stamp pop, code entry, scanner sheet, no-plan screen. **Not compiled here — treat as a guide, fix small API mismatches.** |
| `assets/` | `agency-logo-512.png` (app logo), `google-g.png`. |
| `reference/screens/` + `prototype/*.html` | All boards: 01 login · 02 business · 03 loyalty · 04 no plan · 05 join QR. |

## Build order
1. Theme + adaptive styles (`SwiftUI/Theme.swift`, `AdaptiveStyles.swift`).
2. Auth flow + Keychain session + Face ID.
3. Root `TabView` (`RootView.swift`) with the iOS 26 / 17 split.
4. Business tab.
5. Loyalty tab, member screen, no-plan screen.
6. Scanner (VisionKit `DataScannerViewController`, fallback AVFoundation) + stamp sheet + Undo.
7. Dark mode pass, Dynamic Type pass, Reduce Motion pass, checklist.

## Needed from Ali before shipping
- **1024×1024 app icon** (the 512 px logo here is fine for the login screen, not for the App Store). Full-bleed square, no rounded corners — iOS rounds it.
- App name under the icon (default **"Client Hub"**, ≤ 12 characters).
- Apple Developer **organization** account (Ali Samadii LLC) for the bundle ID.

## CLAUDE.md snippet
```md
## Owner app (iOS) — design handoff
- Spec: `design/ios-owner-app-handoff/` — README, SCREENS, MOTION-SPEC, DATA-AND-API, tokens.json, ICONS, SwiftUI/ reference, reference/screens.
- Deployment target iOS 17. Use `if #available(iOS 26, *)` for Liquid Glass (`.glassEffect`, `.glassProminent`, `Tab(role: .search)`); iOS 17–18 get the Classic look from AdaptiveStyles.swift. Never ship iOS-26-only APIs without a fallback.
- Button shapes stay native per version: capsule on iOS 26, rounded rect (12 / 8) on iOS 17–18. Main buttons 44 pt tall, small 34 pt. One primary button per screen.
- Text on coral (#FC8464) fills is charcoal #221F1C, never white (`.glassProminent` defaults to white — override). Coral as TEXT on light backgrounds uses accentInk #C2502F (light) / #FC8464 (dark).
- Glass is chrome only (tab bar, bar buttons, floating actions, menus). Lists, cards and the pass stay opaque.
- Font: system SF Pro (not rounded) to match the agency web; Dynamic Type text styles.
- Staggered entrances: one `arrived` flag set in `.task` after ~20 ms + per-element `.animation(value:)` with delays. Never `withAnimation` in `.onAppear`.
- Unknown numbers show "—". Members and stamps come from the API; never compute plan limits on device.
- Haptics with `.sensoryFeedback`: stamp added = .success, undo = .impact(.light), tab/segment = .selection, error = .error.
```
