// Plain-text prompts a client pastes into ChatGPT, Claude or Cursor together
// with their website code. Every fact mirrors apps/api/public/leads.js and
// reviews.js; keep the three in sync.

type Embed = { apiUrl: string; projectId: string };

/** The project's business phone when it is set in the hub, so the fallback shows a real number. */
export const leadsPrompt = ({ apiUrl, projectId, phone }: Embed & { phone?: string | null }) =>
  `You are editing my website. Install the lead capture script from my hub and wire up my contact forms to it.

1. Add this tag to every page (in <head> or before </body>, same place on every page):
<script src="${apiUrl}/leads.js" data-key="${projectId}" defer></script>

2. Wire up each contact form. The script takes over any <form data-lead-form="..."> on submit: it stops the normal submit, posts every input to my hub along with the visitor's attribution (Google Ads click ids, utm_* parameters, referrer and landing page kept in first-party cookies), disables the submit button while sending, then shows a thank-you message. No per-field code is needed.

Form contract:
- data-lead-form="Contact" on the <form>. The value is the form name shown in my hub (use a different name per form, e.g. "Quote", "Footer").
- Inputs are recognised by their name attribute: name (or full_name, or first_name + last_name), email, phone (or tel), message. Any other named input still comes through and shows on the lead as an extra field, so keep inputs named.
- A hidden honeypot input named _hp. It must exist, stay empty and be hidden from people (style="display:none" tabindex="-1" autocomplete="off"). Bots fill it in and get filtered out.
- Optional on the form: data-success="..." (thank-you text), data-redirect="/thank-you" (go to a page instead of showing text), data-conversion="AW-XXXX/abc" (Google Ads conversion label; on success the script calls gtag("event", "conversion", { send_to: ... }) if gtag is on the page).
- Optional: an element with [data-lead-message] inside the form. The script writes the thank-you or error text into it. If it is missing, the script appends a <p data-lead-message role="status"> to the form.

Example:
<form data-lead-form="Contact" data-success="Thanks! We'll be in touch soon.">
  <input name="name" placeholder="Your name" required />
  <input name="email" type="email" placeholder="Email" required />
  <input name="phone" type="tel" placeholder="Phone" />
  <textarea name="message" placeholder="How can we help?"></textarea>
  <!-- honeypot: hidden from people, bots fill it in -->
  <input name="_hp" type="text" style="display:none" tabindex="-1" autocomplete="off" />
  <button type="submit">Send</button>
</form>

3. Only if the form already has its own validation or result UI: the script dispatches three cancelable events on the form, all bubbling. Call event.preventDefault() on one to own that step while the script still does the sending.
- lead:beforesubmit fires before the request; preventDefault() aborts the send (run validation here).
- lead:success fires on a 2xx; preventDefault() suppresses the built-in thank-you so the page shows its own.
- lead:error fires on failure; event.detail = { status, message } is the server's reason (e.g. 429 "Too many requests."); preventDefault() suppresses the built-in error so the page can show detail.message itself.
The attribution cookies, honeypot and data-conversion still work when the page owns the UI. If the form has no custom UI, leave the events alone.

4. Fallback when the script is down. If leads.js is blocked or my hub is unreachable, a data-lead-form form has no action of its own, so a visitor would get a page reload and nothing sent. Add this once, in the same shared place as the script tag, so every form still gives people a way to reach me. When the script loads it sets data-lead-script="ready" on <html> and calls preventDefault() on every data-lead-form submit; the fallback hides the whole form and shows a notice with my phone and email instead, as soon as the page has loaded without that mark, and also when a send fails because nothing can get through.
<script>
  (function () {
    var PHONE = "${phone || "..."}"; // ${phone ? "my business phone from my hub, keep it" : "my business phone, exactly as the site shows it"}
    var EMAIL = "..."; // my business email, exactly as the site shows it
    var GRACE_MS = 3000; // leads.js is deferred; give it this long after load before deciding it is down
    function fallback(form) {
      if (!form || form.hasAttribute("data-lead-fallback")) return;
      form.setAttribute("data-lead-fallback", "1");
      form.hidden = true;
      var note = document.createElement("div");
      note.setAttribute("data-lead-fallback", "");
      note.setAttribute("role", "alert");
      note.innerHTML = "Our contact form is having trouble right now. Please call us at " +
        '<a href="tel:' + PHONE + '">' + PHONE + '</a> or email <a href="mailto:' + EMAIL + '">' + EMAIL + "</a>.";
      form.parentNode.insertBefore(note, form);
    }
    function scriptAlive() { return document.documentElement.getAttribute("data-lead-script") === "ready"; }
    function fallbackAll() {
      if (scriptAlive()) return;
      var forms = document.querySelectorAll("form[data-lead-form]");
      for (var i = 0; i < forms.length; i++) fallback(forms[i]);
    }
    // 1. The script never loaded (blocked, 404, hub down): hide every form after the grace period.
    function armed() { setTimeout(fallbackAll, GRACE_MS); }
    if (document.readyState === "complete") armed(); else window.addEventListener("load", armed);
    // 2. A submit that reaches the page un-prevented means the script is not running right now.
    document.addEventListener("submit", function (event) {
      var form = event.target;
      if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-lead-form") || event.defaultPrevented) return;
      event.preventDefault();
      fallback(form);
    });
    // 3. The script ran but nothing could get through (network, blocked origin, hub error).
    document.addEventListener("lead:error", function (event) {
      var status = (event.detail && event.detail.status) || 0;
      if (status === 0 || status === 403 || status === 404 || status >= 500) {
        event.preventDefault();
        fallback(event.target);
      }
    });
  })();
</script>
${phone ? "PHONE is already my business phone from my hub; keep it unless the site shows a different one. Fill EMAIL with the email address" : "Fill PHONE and EMAIL with the phone number and email address"} already shown on my site (footer, contact page). If the site has no email, drop the email link and its sentence; if it has no phone either, leave the fallback text without links and tell me. 400 and 429 are about one submission (bad input, too many requests), so the built-in message stays for those; the fallback only takes over when nothing can get through. Do not move the fallback into a framework component that only mounts on some pages; it must sit next to the script tag so every page with a form has it.

Rules:
- Do not call the API endpoint directly and do not write your own fetch; the script does the POST.
- Do not rename any data-* attribute, event name or the _hp input.
- Keep the honeypot on every form.
- Keep the fallback script on every page that has the leads tag, keep data-lead-form on the forms, and do not set data-lead-script yourself; the fallback relies on both.
- Style the form, inputs, message and [data-lead-fallback] note freely; the script only reads names and attributes.
- The script only works on my site's allowed domains (set in my hub under Settings), so it will not send from a random local preview URL. That is expected.

When you are done, tell me:
1. Which files you changed and where the script tag was added.
2. Each form you wired, its data-lead-form name, and the input names it sends.
3. The phone and email the fallback shows and where on the site you took them from.
4. Anything you could not wire up (a form built by a plugin, a form with no name attributes) and what I should do about it.`;

export const reviewsPrompt = ({ apiUrl, projectId }: Embed) =>
  `You are editing my website. Install the Google reviews script from my hub and show my reviews on the page.

1. Add this tag to the page that shows reviews (or once in <head> if the site uses client-side navigation such as Astro's ClientRouter; the script fills the new page again after each astro:after-swap):
<script src="${apiUrl}/reviews.js" data-key="${projectId}" defer></script>
Optional on the script tag: data-limit="6" to load fewer reviews (default 20, max 50).

2. Add the markup. The script fills it in with plain text, never HTML, and needs no JavaScript on the page:
- [data-reviews-rating] gets the Google rating, e.g. "4.9".
- [data-reviews-count] gets the total number of Google reviews, e.g. "263".
- [data-reviews-name] gets the business name.
- a[data-reviews-write] gets href = Google's "write a review" page.
- a[data-reviews-maps] gets href = the Google listing.
- <template data-review-template> is cloned once per review and each copy is inserted where the template sits. Inside it, elements carry data-review="stars" ("★★★★★" plus an aria-label), data-review="text", data-review="author", data-review="date" ("Nov 2026"; a <time> also gets a datetime attribute), data-review="photo" on an <img> (src = reviewer photo), data-review="reply" (owner reply), data-review="link" on an <a> (href = the review on Google).
- An element is removed from its copy when the value is missing (no photo, no reply, no link). A link with no URL is removed too.
- Only 5-star reviews with written text are returned, so no filtering is needed on the page.

Example markup (use it as the starting point and style it to match the site):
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

3. Only if a custom layout needs it (a slider, a framework component): the data is also on window.hubReviews and in events fired on document:
- reviews:load fires once, event.detail = { business: { name, rating, totalReviews, writeReviewUrl, mapsUrl }, reviews: [{ id, author, photo, rating, text, publishedAt, reply, url }] }.
- reviews:render fires after every fill-in pass (first load, and again after a client-side page swap), same detail. Start sliders here.
- reviews:error fires with event.detail = { status, message }.
A template is only filled once (it gets data-review-rendered). If the template markup is enough, do not add any JavaScript.

Rules:
- Do not call the API endpoint directly and do not write your own fetch; the script loads the reviews.
- Do not rename any data-* attribute or event name.
- Style the markup freely (grid, cards, slider); the script only reads attributes.
- Keep a filled-in span inside one text element. The script sets plain text with no spaces around it, so if a button or link is display: flex or inline-flex with a gap (common for icon buttons), each piece of text around the span becomes its own flex item and the gap shows up as extra space on both sides of the number. Write <a class="btn"><span>Read all <span data-reviews-count></span> reviews on Google</span></a>, not <a class="btn">Read all <span data-reviews-count></span> reviews on Google</a>. Same for data-reviews-rating and data-reviews-name.
- The script only works on my site's allowed domains (set in my hub under Settings), so reviews will not load on a random local preview URL. That is expected.

When you are done, tell me:
1. Which files you changed and where the script tag was added.
2. Which page and section shows the reviews, and which data-review fields the template uses.
3. Anything you could not do (a page builder that strips <template>, a slider that needs the reviews:render event) and what I should do about it.`;

export const reviewsWidgetPrompt = ({ apiUrl, projectId }: Embed) =>
  `You are editing my website. Add my Google reviews widget from my hub.

1. Add this script tag once (in <head>, or before </body>). With client-side navigation such as Astro's ClientRouter, put it in the shared layout; it renders again after each astro:after-swap:
<script src="${apiUrl}/reviews-widget.js" data-key="${projectId}" defer></script>

2. Add an empty placeholder where the reviews should appear, usually a section on the home page:
<div data-ah-reviews></div>
The widget draws the layout, colors and text I picked in my hub inside it, including its own heading, so do not add a heading or a wrapper section around it.

3. Optional: more than one placement is fine. data-layout on a placeholder overrides the layout for that spot only, for example a slim line above the contact form:
<div data-ah-reviews data-layout="strip"></div>
Layouts: carousel, masonry, quote, marquee, badge, summary, bubbles, spotlight, strip, strip-mini, photo-cards. "badge" floats in a corner of the page, so its placeholder can go anywhere.

Rules:
- Do not style the inside of the widget; it renders in a Shadow DOM and takes the page's font. Give the placeholder width (full width of the content column) and nothing else.
- Do not call the API endpoint or write your own fetch; the script loads everything.
- If there are no reviews to show, the placeholder stays empty and takes no space. That is expected.
- The script only works on my site's allowed domains (set in my hub under Settings), so it shows nothing on a random local preview URL.

When you are done, tell me:
1. Which files you changed and where the script tag was added.
2. Which page and section each placeholder is on, with any data-layout you used.
3. Anything you could not do and what I should do about it.`;

/** The standard Google tag for a GA4 web stream, exactly as Google prints it. */
export const gtagSnippet = (measurementId: string) =>
  `<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=${measurementId}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${measurementId}');
</script>`;

export const gaPrompt = ({ measurementId }: { measurementId: string }) =>
  `You are editing my website. Install Google Analytics on it with the tag ID ${measurementId}.

1. Add this snippet inside <head> on every page of the site, as high as possible:
${gtagSnippet(measurementId)}

2. Put it in the one place every page shares, not page by page:
- Astro: the shared layout component in src/layouts (inside its <head>), using is:inline on both script tags so Astro does not bundle or move them.
- Next.js App Router: the root app/layout file, with next/script and strategy="afterInteractive" for the external script, plus an inline next/script with the dataLayer lines.
- Plain HTML: every .html file's <head>.
- Any other framework: its root layout or document template.

3. If the site already has a Google tag (a script from googletagmanager.com/gtag/js or a gtag('config', ...) call), do not add a second copy of the loader. Add gtag('config', '${measurementId}'); after the existing config line so both tags receive the data.

Rules:
- Keep the tag ID exactly ${measurementId}.
- Do not wrap the tag in a cookie banner or consent check unless the site already has one; if it does, keep the existing consent logic and add this tag the same way the other scripts are added.
- Do not add any other analytics or tracking.

When you are done, tell me:
1. Which file you changed and where in it the snippet sits.
2. Whether a Google tag was already present and how you merged them.
3. Anything you could not do (a page builder with no head access) and what I should do about it.`;
