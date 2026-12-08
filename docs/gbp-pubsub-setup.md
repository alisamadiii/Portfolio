# Google Business Profile → Pub/Sub → webhook (setup log)

How new and edited Google reviews reach the hub within seconds instead of at the
next 10-minute sync. Set up 2026-12-08 in Google Cloud project **alisamadiillc**
(number `102334616068`, organization `775961309100`, alisamadii.com).

## How it works

```
Review posted / edited on Google
   │
   ▼
Google Business Profile ──publishes──▶ Topic  projects/alisamadiillc/topics/gbp-reviews
                                          │
                                          ▼
                                Subscription  gbp-reviews-push   (push, signed)
                                          │  POST + OIDC token (audience = the URL,
                                          │  signed as gbp-pubsub-push@…)
                                          ▼
                        https://api.alisamadii.com/api/webhook/gbp
                                          │  verify token → find the project(s) with
                                          │  that listing → 204 → syncGbpProject()
                                          ▼
                        hub_review saved, AI draft queued, bell notification
```

- **Topic**: a mailbox Google drops messages into. Google Business Profile can
  only publish to a topic; it can't call a URL directly.
- **Push subscription**: POSTs each message to our URL and retries until it gets
  a 2xx (10 s → 10 min backoff, messages kept 1 day).
- **Service account `gbp-pubsub-push`**: the identity the push is signed as. Our
  route only accepts tokens signed by Google, for our URL, from this account, so
  nobody can POST fake reviews.
- **Notification setting**: per Google *account* (not per listing). Our code sets
  it with `setGbpNotifications()` (`packages/trpc/src/lib/gbp.ts`) when a business
  connects, and the daily cron re-applies it (`ensureGbpNotifications`).
- **What it carries**: `NEW_REVIEW` and `UPDATED_REVIEW` only. Google sends no
  event for deleted reviews; the sync removes those (`needsFullSync`).
- The 10-minute cron (`/api/cron/reviews-ai`) keeps running as a fallback.

## Code

| Piece | File |
|---|---|
| Webhook route (verify token, find projects, sync after 204) | `apps/api/app/api/webhook/gbp/route.ts` |
| Message parser (pure, tested) | `parseGbpNotification` in `packages/trpc/src/lib/reviews-ai-shared.ts` |
| Register an account's notifications | `setGbpNotifications` in `packages/trpc/src/lib/gbp.ts` |
| Called on connect / daily | `google.connect` (`routers/google.ts`), `ensureGbpNotifications` (`lib/google-sync.ts`) in `/api/cron/google-reviews` |

## Env vars (Coolify → api service, and local `apps/api/.env`)

```
GBP_PUBSUB_TOPIC=projects/alisamadiillc/topics/gbp-reviews
GBP_PUBSUB_AUDIENCE=https://api.alisamadii.com/api/webhook/gbp
GBP_PUBSUB_SERVICE_ACCOUNT=gbp-pubsub-push@alisamadiillc.iam.gserviceaccount.com
```

Unset = no webhook (the route answers 401, accounts aren't registered) and the
cron keeps polling.

## Steps taken

### 1. Enable the APIs (done in the Console by Ali)
APIs & Services → Library → enable **Cloud Pub/Sub API** and **My Business
Notifications API**.

```bash
gcloud services enable pubsub.googleapis.com mybusinessnotifications.googleapis.com --project alisamadiillc
```

### 2. Create the topic (Console, Ali)
Pub/Sub → Topics → Create topic → ID `gbp-reviews`, **"Add a default
subscription" unticked** (a default one is a pull subscription nobody reads; it
would fill up).

```bash
gcloud pubsub topics create gbp-reviews --project alisamadiillc
```

### 3. Let Google Business Profile publish (Console, Ali)
Topic → Permissions → Add principal
`mybusiness-api-pubsub@system.gserviceaccount.com` → role **Pub/Sub Publisher**.

**Gotcha: "IAM policy update failed … Domain Restricted Sharing".** New Workspace
organizations enforce `constraints/iam.allowedPolicyMemberDomains`: only accounts
from our own organization (customer `C04gnggaf`) can be granted access. Google's
own service accounts are outside it, so the grant is blocked. Fix: override the
policy on **this project only**, grant, then restore it. Grants made while it was
off stay valid (the policy only checks new grants).

Console: IAM & Admin → Organization Policies → *Domain restricted sharing* →
Manage policy → Override parent's policy → Replace → rule **Allow All** → Set
policy. (Needs the **Organization Policy Administrator** role on the
organization; a Workspace super admin can grant it to themselves under IAM with
the organization selected.)

```bash
gcloud pubsub topics add-iam-policy-binding gbp-reviews --project alisamadiillc \
  --member=serviceAccount:mybusiness-api-pubsub@system.gserviceaccount.com \
  --role=roles/pubsub.publisher
```

### 4. Service account that signs the pushes (gcloud, Claude)
```bash
gcloud iam service-accounts create gbp-pubsub-push --project alisamadiillc \
  --display-name="GBP Pub/Sub push" \
  --description="Signs Pub/Sub pushes to /api/webhook/gbp (Google page review notifications)"
```
No roles needed: it only signs tokens.

Pub/Sub's own agent must be allowed to mint tokens for it (needed on older
projects, harmless otherwise). Done while the policy override was still on,
because the agent is a Google-owned account:
```bash
gcloud iam service-accounts add-iam-policy-binding \
  gbp-pubsub-push@alisamadiillc.iam.gserviceaccount.com --project alisamadiillc \
  --member=serviceAccount:service-102334616068@gcp-sa-pubsub.iam.gserviceaccount.com \
  --role=roles/iam.serviceAccountTokenCreator
```

### 5. Push subscription (gcloud, Claude)
```bash
gcloud pubsub subscriptions create gbp-reviews-push --project alisamadiillc \
  --topic gbp-reviews \
  --push-endpoint=https://api.alisamadii.com/api/webhook/gbp \
  --push-auth-service-account=gbp-pubsub-push@alisamadiillc.iam.gserviceaccount.com \
  --push-auth-token-audience=https://api.alisamadii.com/api/webhook/gbp \
  --ack-deadline=30 --min-retry-delay=10s --max-retry-delay=600s \
  --message-retention-duration=1d
```

### 6. Restore the organization policy (gcloud, Claude)
Remove the project override so it inherits the organization's rule again:
```bash
gcloud resource-manager org-policies delete iam.allowedPolicyMemberDomains --project alisamadiillc
gcloud resource-manager org-policies describe iam.allowedPolicyMemberDomains --project alisamadiillc --effective
# → allowedValues: [C04gnggaf]
```
The publisher grant from step 3 is still in place afterwards.

## Checking it

- **Topic permissions**: `gcloud pubsub topics get-iam-policy gbp-reviews --project alisamadiillc`
  shows `mybusiness-api-pubsub@system.gserviceaccount.com` as `roles/pubsub.publisher`.
- **Subscription**: `gcloud pubsub subscriptions describe gbp-reviews-push --project alisamadiillc`.
- **Test push** (after deploy): Pub/Sub → Topics → gbp-reviews → Messages →
  Publish message `{"type":"TEST"}`. The route verifies it, ignores the type and
  answers 204. Subscription → Metrics should show successful pushes and no
  growing backlog. A **401** means the audience or service account in the env
  vars doesn't match the subscription.
- **Real test**: leave a review on a connected listing; it appears on the Google
  page within seconds.
- **Logs**: api container logs show `[webhook/gbp] …` on sync errors and
  `[gbp] notifications for …` if registering an account failed (most often: the
  publisher grant in step 3 is missing).

## Local testing with a real signed token

Mint a token exactly like Pub/Sub would and POST a sample message to the local
api. Your user needs `roles/iam.serviceAccountTokenCreator` on the service
account (in-domain, so the org policy allows it). Grant it for the test, remove
it after (IAM changes take a few minutes to apply):

```bash
gcloud iam service-accounts add-iam-policy-binding gbp-pubsub-push@alisamadiillc.iam.gserviceaccount.com \
  --project alisamadiillc --member=user:a@alisamadii.com --role=roles/iam.serviceAccountTokenCreator
# … test …
gcloud iam service-accounts remove-iam-policy-binding gbp-pubsub-push@alisamadiillc.iam.gserviceaccount.com \
  --project alisamadiillc --member=user:a@alisamadii.com --role=roles/iam.serviceAccountTokenCreator
```

```bash
SA=gbp-pubsub-push@alisamadiillc.iam.gserviceaccount.com
URL=https://api.alisamadii.com/api/webhook/gbp
TOKEN=$(gcloud auth print-identity-token --impersonate-service-account=$SA --audiences=$URL --include-email)
DATA=$(printf '{"type":"NEW_REVIEW","location":"accounts/<account>/locations/<location>"}' | base64)
curl -i -X POST http://localhost:3000/api/webhook/gbp \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"message\":{\"data\":\"$DATA\",\"messageId\":\"1\"}}"
```
Expect `204`, then the project's sync in the api log / new rows in `hub_review`.

**Result 2026-12-08:** real signed token → `204` and the connected project
(Ali Samadi Agency) synced right after (`hub_review_ai.last_synced_at` updated,
no error); tampered token → `401`. Temporary Token Creator grant removed after.

## API usage (quota 300 requests/minute per Cloud project, no daily cap)

- 10-minute `reviews-ai` task: 1 reviews request per connected project per run
  (newest 50 by update time). About 144 a day per project.
- Only the newest 100 reviews per project are saved (`MAX_SAVED` in
  `google-sync.ts`, older rows trimmed). A full read (daily sync, Sync now,
  first connect, or Google's total dropping since the last sync) is 2 requests.
- Token refreshes go to Google's OAuth endpoint and don't count.
- Runs go 3 projects at a time, so a run only nears 300/minute at roughly
  200 to 300 connected projects. Spread the runs out before that.
- Google can list a review before counting it in `totalReviewCount` (still
  checking it). A review missing from one answer is only flagged
  `deleted_on_google`, never deleted, so it can come back without a second email.

## Status 2026-12-08

The push path works (a published `{"type":"TEST"}` came back `ack_204`), but
Google sent no notification for two test reviews left from the owner's own
account, although the notification setting is correct. The 10-minute task
picked both up. Next test: a review from an account that doesn't manage the
listing. If Google still sends nothing after a few days, drop the 3
`GBP_PUBSUB_*` env vars and rely on the 10-minute task.

## Still to do in production
1. Add the 3 env vars to the Coolify **api** service.
2. Push + deploy.
3. Publish `{"type":"TEST"}` on the topic and check the subscription metrics.
4. Optional: the 10-minute `reviews-ai` Coolify task can drop to hourly once
   pushes are confirmed working (it's only a fallback now).
