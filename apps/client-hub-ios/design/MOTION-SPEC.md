# MOTION-SPEC — owner app
Springs: **bouncy** `.spring(response: 0.5, dampingFraction: 0.68)` (things a finger touches) · **soft** `.smooth(duration: 0.6)` (things that travel).
Reduce Motion: all springs → 200 ms cross-fade; no pops, no shakes (use color flash), no stagger.

| # | Trigger | Element | From → To | Timing | Haptic |
|---|---|---|---|---|---|
| 1 | Login screen appears | logo, title, text, group, button | opacity 0, y +12 → 1, 0 | soft, stagger 70 ms (arrived flag in `.task` after 20 ms) | — |
| 2 | Tap Send code | button label | "Send code" → spinner | 150 ms fade | `.impact(.medium)` |
| 3 | Code sent | push code screen | system push | system | — |
| 4 | Each digit typed | active ring | moves to next box | bouncy | `.selection` |
| 5 | Wrong code | boxes row | x: 0 → −10 → 10 → −6 → 6 → 0 | 400 ms | `.error` |
| 6 | Right code | screen | cross-fade into TabView, tab bar rises 24 pt | soft | `.success` |
| 7 | Tab change | selection lens (26) / tint | system | system | `.selection` |
| 7b | Tab reappears | tab content | nothing: no stagger, no fade. `.task` re-fires on reappear, so loads triggered by reappearance pass `animated: false` | — | — |
| 8 | Project switch | whole tab content | opacity 1 → 0 → 1, data reloads | 250 ms each | `.selection` |
| 9 | Copy link | toast "Link copied" from top | y −20, opacity 0 → 0, 1; hide after 1.6 s | bouncy | `.success` |
| 10 | Any button press | button | scale 1 → 0.96 → 1 | bouncy | — |
| 11 | Scan detects a card | frame corners | animate to the QR bounds, then fade | 250 ms ease-out | `.impact(.light)` |
| 12 | Result sheet | sheet | from bottom (iOS 26: floating detent) | system sheet | — |
| 13 | Add a stamp | new stamp circle | scale 0.3, opacity 0 → 1.15 → 1 | bouncy (≈520 ms) | `.success` |
| 14 | Add a stamp | "7/8" counter | numeric text transition (`.contentTransition(.numericText())`) | bouncy | — |
| 15 | Card full | "Reward ready" pill + Give reward | fade + y 8 → 0 | soft, 150 ms after #13 | `.success` (second, lighter) |
| 16 | Undo | last stamp | scale 1 → 0.6, opacity → 0 | 200 ms | `.impact(.light)` |
| 17 | Undo window | Undo button | visible 5 s, then fade out | 250 ms | — |
| 18 | Members filter | list rows | `.animation(.smooth, value: filter)` | soft | `.selection` |
| 19 | Pull to refresh | system | — | — | — |
| 20 | No-plan screen appears | front pass | rotate 6° → 2°, y 20 → 0, opacity 0 → 1; back pass follows 80 ms later | soft | — |

| 21 | Join QR opens | screen brightness | current → 1.0 | 300 ms | — |
| 22 | Customer joined | QR card → success card | cross-fade + check pop (bouncy), confetti below | 450 ms | `.success` |
| 23 | 5 s after joined | success → QR | cross-fade, ring counts down | 300 ms | — |

Rules learned on earlier apps (Barnameh / Dirplay):
- Staggered entrances: one `@State var arrived = false`, set it in `.task { try? await Task.sleep(for: .milliseconds(20)); arrived = true }`, each element `.opacity(arrived ? 1 : 0).offset(y: arrived ? 0 : 12).animation(.smooth.delay(Double(i) * 0.07), value: arrived)`. Never `withAnimation` in `.onAppear` (it collapses into one fade).
- `.glassProminent` draws white labels — set `.foregroundStyle(Color.onAccent)` on the label.
- Don't put glass on content (lists, pass, stats). Glass = tab bar, bar buttons, chips, menus, floating sheet.
