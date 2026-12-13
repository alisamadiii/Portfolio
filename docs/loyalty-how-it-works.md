# Loyalty cards: how it works

Digital stamp cards that live in the customer's Apple Wallet (Google Wallet is parked). One business = one card design, one customer = one card (a member row). No customer app.

## The pieces

| Piece | Where | What it does |
|---|---|---|
| Hub studio `/loyalty` | `apps/hub/components/loyalty/` | Members, Design, Messages, Share, Plan. Design edits are a draft until Publish. |
| Server | `packages/trpc/src/lib/loyalty/`, router `loyalty` | Settings, members, stamps, pass building, pushes, billing. Runs on the api (Coolify). |
| Tables | `hub_loyalty_settings` (design, draft, plan), `hub_loyalty_member`, `hub_loyalty_event` (every stamp / reward / undo / wallet add), `hub_loyalty_device` (Apple push registrations), `hub_loyalty_message`, `hub_loyalty_code` | Postgres on Neon. |
| Public pages (hub, no DB) | `/<slug>` sign-up, `/<slug>/card/<token>` the card online, `/s/<token>` staff scanner | Signed links, no login. The hub asks the api for data (`/api/loyalty/site/<slug>`). |
| Public api | `/api/loyalty/[projectId]/{config,join,verify,code,wallet-status}` | Sign-up widget and hosted form talk to these. `apps/api/public/loyalty-widget.js` = embed for the client's site. |
| Wallet api | `/api/wallet/apple/pass/<token>`, `/api/wallet/apple/v1/*`, `/api/wallet/google/save/<token>` | Pass download + Apple's pass web service (below). |
| Owner iOS app | `apps/client-hub-ios/` | Scan, stamp, add members. Talks to the same tRPC (`loyalty.*`, `ownerApp.*`). TestFlight invite only. |
| Images | R2 under `loyalty/<projectId>/` (logo, cover, poster) | `card-images.ts` crops and stores; old crops swept. |

## Customer journey

1. **Join**: customer scans the counter QR (`/<slug>`) or the widget on the site, enters name + email (+ phone). `joinLoyalty` creates the member (serial = QR code, unique token), creates/links the Inbox contact, logs `loyalty_joined`. Nothing is emailed.
2. **Add to Apple Wallet**: the button downloads `/api/wallet/apple/pass/<memberToken>`, a signed `.pkpass`. Safari hands it to Wallet.
3. **Stamp**: staff scans the card QR with the owner app or the scanner page (`/s/<token>`). `act` adds a stamp (60 s cooldown), logs the event with source + user, and pushes the pass. Reward when stamps reach `stampsRequired`; redeem resets `stamps - required`. Undo: 5 s in the UI, 30 s on the server.
4. **Lost card**: "Find my card" emails a 6-digit code (`hub_loyalty_code`), the only email in the whole flow.

## The Apple connection

Apple Wallet needs three things from us: a signed pass file, a web service it can call, and pushes when something changes.

**1. The pass file (`apple-pass.ts`)**
- Built with `passkit-generator`, signed with our Pass Type ID certificate (`pass.com.alisamadii.loyalty`, team `W45LTMQM77`) + Apple WWDR cert. Envs `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`, `APPLE_PASS_CERT`, `APPLE_PASS_KEY`, `APPLE_WWDR_CERT` on the api.
- Contents: `pass.json` (fields, colors, barcode = member serial, `webServiceURL` + per-member `authenticationToken`), `icon`, `logo`, `strip` (the stamp band, rendered by us at 375×144 pt in 1x/2x/3x), and for the Poster style `artwork@2x.png` + `background@2x.png`.
- Styles: Clean, Photo + stamps, Bold = a `storeCard` pass with a different strip. Poster = `posterGeneric` (iOS 27+) **plus** the same `storeCard` as fallback: iOS 26 and older never see the poster, they get the Photo look (cover photo, else a wide crop of the poster artwork). Text inside images is drawn as font outlines (embedded Inter), so the server needs no fonts.
- Back of the pass: `latest` (messages), address, hours, Google review link, website, how it works, card link, rewards used.

**2. The pass web service (`/api/wallet/apple/v1/*`)**
Apple's fixed contract. Wallet calls us, authenticated with the pass's `authenticationToken`:
- `POST /devices/<device>/registrations/<passType>/<serial>` when the card is added: we store the device + APNs push token in `hub_loyalty_device` and mark the member `wallet_status = added` (`markWalletAdded`). This is the **only** way we know a card is in Wallet; the sign-up page polls `/wallet-status` for 20 s after the button.
- `DELETE` of that registration when the customer removes the card → `markWalletRemovedIfGone`.
- `GET /devices/<device>/registrations/<passType>?passesUpdatedSince=` → which serials changed.
- `GET /passes/<passType>/<serial>` → the fresh `.pkpass` (same builder as the download).
- `POST /log` → Wallet's error log lines, we print them.

**3. Pushes (`apple-push.ts`)**
When a member changes (stamp, reward, undo), when Publish changes the design, or when a Message is sent, we `POST https://api.push.apple.com/3/device/<pushToken>` over HTTP/2 with an empty payload, using the same Pass Type ID cert as TLS client cert (topic = pass type id). Wallet then calls the web service above and downloads the new pass. A field with `changeMessage` (stamp count, reward ready, `latest` message) makes iPhone show a lock-screen notification. Tokens Apple answers 410 for are deleted.

So: **nothing is "live"** on the card. Every change = we rebuild the pass, Apple fetches it. Wallet keeps the look it was added with until it fetches again, and a device that never registered (no push token) only updates when the customer re-adds the card.

## Design → card

`hub_loyalty_settings` holds the published design in columns and the in-progress one in `draft` (jsonb). The hub preview, public pages, widget and owner app all render from the same design keys (`shared.ts`: `passColors`, `stampsLeftText`, `DEFAULT_LOYALTY_DESIGN`). Publish: copies draft → columns, caps members' stamps if the card got smaller, refuses Poster without artwork, then pushes every registered device.

## Plans

Free: 5 members, 1 location, no geo, no messages. Paid: its own Stripe product "Loyalty Cards" (Basic $19 / Pro $39 / Business $69, metadata `loyaltyProjectId`). Limits in `plans.ts`: members, locations, geo (lock-screen suggestion near the shop, Apple only, via pass `locations`), messages (Pro+, one per day, text goes into the pass back field `latest` and is pushed).

## Not done / parked

Google Wallet (plan in `client-hub-design/loyalty-handoff/GOOGLE-WALLET-PLAN.md`), SMS of any kind, a customer app.
