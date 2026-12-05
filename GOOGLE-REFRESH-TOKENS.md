# Google refresh tokens (agency account)

Two long-lived refresh tokens live in the **api** service env (Coolify) and in `apps/api/.env` locally. Both belong to the agency Google account (a@alisamadii.com). If one stops working (401 `invalid_grant`, "needs to be reconnected", Ads tab "not connected"), mint a new one in OAuth Playground and replace the env value. Nothing else changes.

## How to mint a token

1. Open https://developers.google.com/oauthplayground
2. Gear icon (top right) → tick **Use your own OAuth credentials** → paste the client id + secret listed below. Without this step the token belongs to Google's playground client and the hub can never refresh it (`unauthorized_client`).
3. Step 1: paste the scopes below (one per line) → **Authorize APIs** → sign in as a@alisamadii.com.
4. Step 2: **Exchange authorization code for tokens** → copy `refresh_token`.
5. Put it in Coolify → api → Environment Variables (production, not preview) and in `apps/api/.env`. Redeploy or restart api.

A response that includes `refresh_token_expires_in` (about 604800 = 7 days) means the OAuth client's consent screen is in Testing mode or you skipped step 2. A good token has no expiry field.

The OAuth client must list `https://developers.google.com/oauthplayground` under Authorized redirect URIs (Google Cloud Console → APIs & Services → Credentials). Otherwise Google shows `redirect_uri_mismatch`.

## Google Analytics + Search Console

Env: `GOOGLE_ANALYTICS_REFRESH_TOKEN` (with `GOOGLE_ANALYTICS_ACCOUNT_ID=417010083`, `GOOGLE_ANALYTICS_EMAIL`, optional `GOOGLE_ANALYTICS_TIME_ZONE`).
OAuth client: the hub sign-in client, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (id starts `102334616068-6`).
Used by: `packages/trpc/src/lib/google-agency.ts` for creating GA4 properties, reading reports, Search Console data, and verifying sites.

Scopes:

```
https://www.googleapis.com/auth/analytics.edit
https://www.googleapis.com/auth/analytics.readonly
https://www.googleapis.com/auth/webmasters
https://www.googleapis.com/auth/siteverification
```

APIs that must be enabled on GCP project 102334616068: Google Analytics Admin API, Google Analytics Data API, Google Search Console API, Site Verification API.

## Google Ads

Env: `GOOGLE_ADS_REFRESH_TOKEN` (with `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID` = the MCC id).
OAuth client: `GOOGLE_ADS_CLIENT_ID` / `GOOGLE_ADS_CLIENT_SECRET` (id starts `102334616068-o`).
Used by: `packages/trpc/src/lib/google-ads.ts` for client ad stats and offline conversion uploads. Sign in as the MCC login.

Scopes:

```
https://www.googleapis.com/auth/adwords
```

Add `https://www.googleapis.com/auth/datamanager` too if the Data Manager API conversion uploads are in use (they need adwords + datamanager on the same token).

## Quick check

```
curl -s -X POST https://oauth2.googleapis.com/token \
  -d client_id=... -d client_secret=... -d grant_type=refresh_token \
  -d refresh_token=... | jq '{error, scope, refresh_token_expires_in}'
```

A healthy token returns `access_token` and the scopes above, no `error`, no `refresh_token_expires_in`.
