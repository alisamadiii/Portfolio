---
title: "Google Reviews on your website"
description: "Save your Google reviews every day and show the 5-star ones on your own website."
order: 6
updatedDate: 2026-11-18
icon: star
---

The **Google Reviews** app keeps a copy of your Google reviews and puts the
best ones on your website. Every review is saved, but your website only shows
**5-star reviews with a written comment**, so every review your visitors see
is a good one.

## Setting it up

1. In Client Hub, open **Settings** and find your business under **Google
   listing** (search the name as it shows on Google, plus your city). Your
   business name, address, phone and hours fill in from Google too.
2. Go to **Apps**, add **Google Reviews** and press **Start syncing**.

Right away we save your **50 newest reviews**. After that we check Google
once a day and add any new ones. Reviews are never removed on their own.

## Choosing what shows

Reviews marked **On website** are the ones your site shows. Each has an eye
button: press it to hide that review from your website. It stays in your
list, so you can show it again later.

**Sync now** checks Google straight away instead of waiting for the daily
check. **Change in Settings** takes you to your Google listing in Settings;
picking a different listing there removes the reviews saved from the old one
and starts over.

## Adding reviews to your website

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
