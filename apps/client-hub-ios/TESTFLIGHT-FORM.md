# TestFlight › Test Information (copy-paste answers)

App Store Connect › My Apps › Client Hub by Ali Samadii › TestFlight › Test Information.
Fill once; it applies to every build. Then create the external group "Clients", add the build, submit, and after Beta App Review enable the public link (paste it into `apps/alisamadii-astro-project/_site.json` → `variables.links.testflight`).

## Beta App Information

**Beta App Description**

```
Client Hub is the iPhone app for business owners who work with Ali Samadii LLC.

Business: your shop card with your Google review link. Share it, show it as a QR, or copy it after a visit.

Loyalty: run your Apple Wallet stamp card from the counter. Scan a customer's card to add a stamp or give the reward, see today's stamps and new members, show the join QR so new customers add the card to their Wallet, or add a member yourself and hand the pass over by AirDrop.

Sign in with the email your agency set up for you. A 6-digit code arrives by email; no password. There is no sign-up inside the app: your agency creates your account.
```

**Feedback Email**

```
a@alisamadii.com
```

**Marketing URL**

```
https://alisamadii.com/app
```

**Privacy Policy URL**

```
https://alisamadii.com/privacy
```

## Beta App Review Information

**Contact Information**

| Field        | Value            |
| ------------ | ---------------- |
| First Name   | Ali              |
| Last Name    | Samadi           |
| Phone number | +1 904 274 2126  |
| Email        | a@alisamadii.com |

**Sign-In Information**

Tick **Sign-in required**.

| Field | Value |
|---|---|
| User name | `review@alisamadii.com` |
| Password | `854841` |

This is the review account: the api gives that email a fixed 6-digit code and sends no email (`OWNER_APP_REVIEW_EMAIL` / `OWNER_APP_REVIEW_CODE` on the api in Coolify, see `packages/auth/src/review-sign-in.ts`). Before submitting: set both envs, redeploy the api, create the hub user `review@alisamadii.com` and add it as a collaborator on one demo project only (e.g. Bunny's Donut Shop), then sign in once from the app yourself to confirm. Unset or rotate the envs after review.

**Review Notes**

```
This app is for existing clients of Ali Samadii LLC (web agency, Jacksonville FL). It is distributed through TestFlight only and will not be submitted to the App Store.

Sign-in: enter the account email on the first screen and tap "Send code". A 6-digit code is emailed to that address (no password). Enter the code to sign in. There is no sign-up inside the app; the agency creates accounts.

Review account: review@alisamadii.com. Tap "Send code", then enter 854841 (this code is fixed for the review account; no email needed).

What to test:
1. Business tab: the shop card shows the business, its Google review link with Share / QR / Copy, and links to the website and Google Business Profile.
2. Loyalty tab: today's numbers and the member list. Tap a member to add a stamp or undo it. "Scan a card" opens the camera to scan a customer's Wallet stamp card (type the code under the QR if no card is handy). The QR button shows the join QR for customers.
3. Add a member (Loyalty › … › Add a member) creates a card and offers AirDrop of the Apple Wallet pass.

Camera is used only to scan the QR on loyalty cards. Face ID is optional (toggle on the code screen) and only unlocks the app. No ads, no in-app purchases, no tracking.
```


## Group submit screen (per build)

When adding the build to the "Clients" group you are asked again:

**What to Test**

```
Sign in, open both tabs, add a stamp to a member and undo it, open the scanner and type a code, show the join QR.
```

Sign-in required: same as above. Export compliance: already answered in the app (no non-exempt encryption), no prompt expected.

## After approval

Clients group › Testers › **Enable Public Link** › copy `https://testflight.apple.com/join/XXXXXXXX` → `_site.json` → deploy the agency site. Client flow: alisamadii.com/app › Join the beta on TestFlight › Accept › Install.
