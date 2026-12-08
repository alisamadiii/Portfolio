---
title: "Google: your reviews and replies"
description: "Bring in every Google review, reply to them with AI in your voice, and show the best ones on your own website."
order: 6
updatedDate: 2026-12-08
icon: star
---

The **Google** page (in the Client Hub sidebar) keeps every one of your
Google reviews in one place. The AI writes a reply to each new review in your
voice, and your best reviews show up on your own website.

## Connecting your Google Business Profile

1. Open **Google** and press **Continue with Google**. Sign in with the Google
   account that manages your business on Google Maps.
2. Pick the business this website is for. You only ever see the businesses
   your own Google account manages. Each website connects to one business.
3. That's it. We bring in all your reviews right away, then check for new
   ones all day.

Once connected, everyone on your team sees the reviews in Client Hub. You can
switch to another business later in **Google › Settings › Change business**.

### How fast new reviews show up

- **New reviews** show up in Client Hub within about 10 minutes. The AI
  writes its reply right away, and the email follows a few seconds later.
- **Sync now** (top right of the Google page) checks Google immediately.
- **Edited reviews** update the same way. If a customer changes their stars
  or their words, you see the new version.
- **Reviews deleted on Google** leave Client Hub and your website within a day.
- Client Hub keeps your **newest 100 reviews**. Your Google rating and review
  count always come straight from Google.
- Google sometimes holds a brand-new review for a while (it checks it for
  spam first). It shows up in Client Hub once Google makes it public.

Nothing about this costs you anything or needs your attention. It runs on its
own around the clock.

### Get access to your listing

If you don't see your business in step 2, your Google account isn't a manager
of it yet. Ask whoever owns the listing to add you: in Google Maps, open the
business, then **Business Profile settings › People and access › Add**, and
enter your email as a **Manager**. Or press **Ask us to set it up** and we'll
help.

## Replying to reviews

In **Settings**, choose how the AI answers:

- **Off**: no AI replies.
- **Suggest** (where you start): the AI writes every reply, and nothing posts
  until you press **Post reply**.
- **Auto**: good reviews (4 and 5 stars, or only 5) get answered on their own
  after the wait you choose. Everything else waits for you. 1 to 3 star reviews
  never post on their own.

On the **Reviews** tab, **Needs your OK** lists the replies waiting for you.
Edit the draft, press **Try another** for a new one, or **Skip this review**.
Editing a draft stops it from posting on its own. Replies you've posted can be
edited or deleted any time.

Add a **sign-off** (like "The Jax Auto Lab team") and a few words on **how you
talk to customers**, and the AI also copies the tone of your past replies.
**Test a reply** shows what the AI would write before you save. We email you
when a reply needs your OK (you can turn that off in Settings).

### Approve from the email

When a review needs your OK, we email you the review and the reply the AI
wrote. Press **Approve and post**: a page opens (no login needed) where you can
change the wording and press **Post reply**. Nothing is posted until you press
it. The link works for 14 days and only for that one review.

When the AI answers a good review on its own (Auto mode), we email you what it
posted, with a link to edit or delete it. Turn either email off in
**Google › Settings**.

## Choosing what shows on your website

5-star reviews with written text show on your website on their own. Open any
review and use **Show on my website** to hide it (or show it again). In
**Website widget** you can turn off **Show new 5-star reviews automatically**,
so only the reviews you pick appear, and choose whether your replies show.

The **Review link** button gives you the link customers use to leave a review,
plus a QR code to print.

## Your reviews widget

**Google › Website widget** puts your reviews on your website, already
designed. Pick one of 10 layouts (a sliding carousel, a big quote, a floating
rating badge, a wall of reviews and more), your brand color and light or dark,
and watch the live preview on desktop and phone. Press **Save and publish**,
then **Copy embed code** and add the two lines to your site (or send them to
whoever looks after it). After that it updates by itself as new reviews come
in.

You can use more than one layout on the same site: add
`data-layout="strip"` to a placeholder to show a slim rating line there,
for example above your contact form.

## Building your own layout

If you'd rather design the reviews section yourself, use the plain script
below instead of the widget.

### Adding reviews to your website

Whoever looks after your website's code adds one line to the page:

```html
<script src="https://api.alisamadii.com/reviews.js" data-key="YOUR_PROJECT_ID" defer></script>
```

Client Hub shows this line with your project already filled in. It only works
on your own website's domains, so nobody can copy your reviews onto another
site.

Then they mark where the reviews go. Each review is a copy of the template,
styled to match your site:

```html
<p><span data-reviews-rating></span> stars from <span data-reviews-count></span> Google reviews</p>
<div class="reviews">
  <template data-review-template>
    <figure>
      <span data-review="stars"></span>
      <p data-review="text"></p>
      <figcaption><span data-review="author"></span>, <time data-review="date"></time></figcaption>
    </figure>
  </template>
</div>
<a data-reviews-write>Leave us a review</a>
```

| Attribute | Fills in |
| --- | --- |
| `data-reviews-rating` | Your Google rating, like 4.9 |
| `data-reviews-count` | How many reviews you have on Google |
| `data-reviews-name` | Your business name |
| `data-reviews-write` (on a link) | Google's "write a review" page |
| `data-reviews-maps` (on a link) | Your Google listing |
| `data-review="author"` | Reviewer's name |
| `data-review="text"` | The review |
| `data-review="stars"` | ★★★★★ |
| `data-review="date"` | Month and year it was posted |
| `data-review="photo"` (on an image) | Reviewer's Google photo |
| `data-review="reply"` | Your reply on Google, if any |
| `data-review="link"` (on a link) | The review on Google |

One thing to watch: the script writes the number as plain text with no
spaces around it. If a button is laid out with `display: flex` and a `gap`
(the usual setup for buttons with an icon), the words before and after the
number become separate flex items and the gap shows up as extra space on
both sides of it. Keep the whole label in one element:

```html
<a class="btn"><span>Read all <span data-reviews-count></span> reviews on Google</span></a>
```

Add `data-limit="6"` to the script tag to load fewer reviews (up to 50).
Developers who build their own layout can listen for the `reviews:load` event
on `document` instead; its `detail` holds the business info and the reviews.
