# Google Business Profile API access application

Form: https://support.google.com/business/contact/api_default
Sign in as: a@alisamadii.com (owner/manager of the profile)
Business: Ali Samadi Agency (Verified, 60 days on 2026-12-05)

## Step: Enter project and company information

**Google Cloud project number**

```
102334616068
```

**Company website**

```
https://www.alisamadii.com
```

**How did you hear about this API access form?**

```
Google Business Profile API developer documentation (developers.google.com/my-business/content/prereqs)
```

**What is the primary reason for seeking access?**

```
To read reviews and post owner replies for the Business Profiles of local businesses we manage, from our client portal.
```

## Later steps (if asked)

**Company name**

```
Ali Samadii LLC
```

**Contact email**

```
a@alisamadii.com
```

**Describe your use case**

```
Ali Samadii LLC is a web agency in Jacksonville, Florida that builds websites and manages Google Business Profiles for local service businesses. Our client portal (Client Hub, app.alisamadii.com) lets each business owner connect their own Business Profile with OAuth (business.manage scope) and manage their Google reviews in one place. We use the API to list the owner's accounts and locations, read new reviews, and post the owner's reply. Replies are drafted for the owner, who can edit, approve or skip them, and the owner chooses which ratings are answered automatically. We do not create, edit or delete locations, and we never post reviews.
```

**Which APIs / features do you need?**

```
Google My Business API v4 (reviews list and reply), My Business Account Management API (accounts), My Business Business Information API (locations, read only).
```

**How many locations / profiles will you manage?**

```
Fewer than 50 today, growing with our client base.
```

**Will end users authenticate with their own Google account?**

```
Yes. Each business owner signs in with their own Google account and grants business.manage. We only act on profiles they own or manage.
```

## After submitting

- Google reviews requests within 14 days and sends a follow-up email.
- Check approval: Cloud Console > APIs & Services > My Business Account Management API > Quotas & System Limits. Requests per minute: 0 = not approved, 300 = approved.
- Once approved: enable "Google My Business API" (it only shows in the library after approval), then connect in Client Hub > Reviews AI.
