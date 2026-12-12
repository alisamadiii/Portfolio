# CHECKLIST — owner app

## Both looks
- [ ] iOS 26 device: floating glass tab bar, Scan circle, glass bar buttons, capsule buttons, floating result sheet.
- [ ] iOS 17 and 18 devices/simulators: classic tab bar with Scan tab, rounded-rect buttons (12 / 8), text bar buttons in accentInk, standard sheet. Nothing crashes, no missing API.
- [ ] Main buttons 44 pt, small 34 pt, one primary per screen.
- [ ] Coral fills always have charcoal text (check `.glassProminent`). Coral text on light uses #C2502F.
- [ ] Light + dark on every screen; Dynamic Type up to AX3 without clipping.
- [ ] Reduce Motion: no pops, no shake, no stagger.

## Login
- [ ] Unknown email gets the same "code sent" response (no account probing) but no email.
- [ ] Code autofills from Mail; auto-submits at 6 digits; wrong code shakes + clears; resend countdown.
- [ ] Face ID on cold start when enabled; fallback to code if Face ID fails 3×.
- [ ] Session in Keychain; sign out clears it.

## Business
- [ ] Project switcher lists only the user's projects; switching reloads both tabs; choice persists.
- [ ] Share / QR / Copy for the review link; QR scans with the iPhone camera.
- [ ] Links open Safari; website status shows down state.

## Loyalty
- [ ] Stats, filters, search, pull to refresh; "—" when unknown.
- [ ] Member screen: add stamp (optimistic + rollback), undo within 5 s, give reward when full.
- [ ] Scanner: VisionKit when supported, AVFoundation otherwise; type code; camera-denied screen; rate-limit message.
- [ ] Wallet pass updates on the customer's iPhone after a stamp (server push).
- [ ] No plan: intro screen, Scan hidden; US storefront shows price + See plans (Safari), others show only "Ask your agency"; returning from Safari refreshes.

## Join QR
- [ ] Opens from the Loyalty QR button and the app-icon quick action.
- [ ] Brightness goes to max and restores; screen doesn't sleep while open.
- [ ] New sign-up shows "{name} joined" within ~2 s; Add first stamp works; returns to the QR after 5 s.
- [ ] Text the link sends one SMS; rate-limited; error shown if it fails.

## Ship
- [ ] 1024 px app icon from Ali (full-bleed, no rounded corners), plus dark + tinted variants for iOS 18+.
- [ ] Camera + Face ID usage strings.
- [ ] Bundle under Ali Samadii LLC developer account.
