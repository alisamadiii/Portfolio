/*!
 * Google reviews widget. Renders the layout the client picked in Client Hub
 * (Google → Website widget) into every <div data-ah-reviews> on the page.
 *
 *   <div data-ah-reviews></div>                 (data-layout="strip" overrides one spot)
 *   <script src="https://api.alisamadii.com/reviews-widget.js" data-key="PROJECT_ID" defer></script>
 *
 * Shadow DOM (host CSS can't reach in, ours can't leak out), inherits the
 * host font. One primary color drives stars, buttons and highlights; text on
 * it is ink or white, whichever contrasts more. Layouts respond to their
 * container width (600 / 820 / 900). Nothing renders without reviews.
 * Design source: client-hub-design/reviews-widgets-handoff/.
 * data-preview="1" (the hub's live preview): no fetch, renders each
 * {type:"ahreviews:config", payload} posted to the window.
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script) return;
  var KEY = script.getAttribute("data-key") || script.getAttribute("data-project") || "";
  var PREVIEW = script.getAttribute("data-preview") === "1";
  var API = (script.getAttribute("data-api") || new URL(script.src).origin).replace(/\/$/, "");
  if (!KEY && !PREVIEW) return;
  if (window.__ahReviewsMounted) return;
  window.__ahReviewsMounted = true;

  var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var INK = "#221F1C";
  var AVATARS = ["#1F4D3A", "#5A3A2E", "#5B5BB5", "#6B6560", "#3D5A73", "#7A4A6B"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // ─── Helpers ──────────────────────────────────────────────────
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var lum = function (h) {
    h = String(h).replace("#", "");
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    var n = parseInt(h, 16) || 0;
    var f = function (c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(((n >> 16) & 255) / 255) + 0.7152 * f(((n >> 8) & 255) / 255) + 0.0722 * f((n & 255) / 255);
  };
  // Ink or white on the accent, whichever has more contrast (same as review-widget-shared.ts).
  var onAccent = function (hex) {
    var l = lum(hex);
    return (l + 0.05) / (lum(INK) + 0.05) >= 1.05 / (l + 0.05) ? INK : "#FFFFFF";
  };
  var date = function (iso, short) {
    var p = String(iso).split("-");
    var m = MONTHS[+p[1] - 1] || "";
    return short ? m + " " + +p[2] : m + " " + +p[2] + ", " + p[0];
  };
  var num = function (n) { return n == null ? "" : String(n); };
  var rating = function (s) { return s.rating == null ? "" : Number(s.rating).toFixed(1); };

  var STAR = '<path d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z"/>';
  var stars = function (n, size) {
    var out = "";
    for (var i = 1; i <= 5; i++) {
      out += '<svg class="' + (i <= n ? "on" : "off") + '" width="' + size + '" height="' + size + '" viewBox="0 0 20 20" aria-hidden="true">' + STAR + "</svg>";
    }
    return '<span class="stars" role="img" aria-label="' + n + ' out of 5 stars">' + out + "</span>";
  };
  var G =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  // The Google "G" unchanged on a white circle, in light and dark.
  var gmark = function (size) { return '<span class="g" style="width:' + size + "px;height:" + size + 'px">' + G + "</span>"; };
  var QUOTE =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/></svg>';
  var ARROW = function (dir) {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (dir < 0 ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6") + '"/></svg>';
  };
  var OUT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';

  var avatar = function (r, size) {
    if (r.photo) return '<img class="av" src="' + esc(r.photo) + '" alt="" width="' + size + '" height="' + size + '" referrerpolicy="no-referrer" loading="lazy" style="width:' + size + "px;height:" + size + 'px">';
    var h = 0;
    for (var i = 0; i < r.name.length; i++) h = (h * 31 + r.name.charCodeAt(i)) >>> 0;
    return '<span class="av" style="width:' + size + "px;height:" + size + "px;background:" + AVATARS[h % AVATARS.length] + ";font-size:" + Math.round(size * 0.38) + 'px">' + esc((r.name.trim()[0] || "?").toUpperCase()) + "</span>";
  };
  var link = function (url, label, cls) {
    return url ? '<a class="' + (cls || "btn sec") + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + label + "</a>" : "";
  };
  var write = function (p, cls) { return link(p.summary.writeReviewUrl, "Write a review", cls || "btn pri"); };
  var seeAll = function (p, label) { return link(p.summary.mapsUrl, label + " " + OUT, "lnk"); };
  var total = function (p) { return p.summary.total != null ? p.summary.total : p.reviews.length; };

  // Header: Google mark · title · "5.0 ★★★★★ 196 reviews on Google" · Write a review.
  var header = function (p, o) {
    o = o || {};
    var s = p.summary;
    return (
      '<div class="hd' + (o.center ? " ctr" : "") + '"><div class="hd-l">' +
      '<div class="src">' + gmark(20) + "Google reviews</div>" +
      '<h2 class="t">' + esc(p.settings.title) + "</h2>" +
      '<div class="sum"><b>' + rating(s) + "</b>" + stars(Math.round(s.rating || 5), 15) + '<span class="mu">' + num(total(p)) + " reviews on Google</span></div></div>" +
      (o.button === false ? "" : write(p)) +
      "</div>"
    );
  };
  var card = function (r, o) {
    o = o || {};
    return (
      '<article class="card' + (o.compact ? " cmp" : "") + '">' +
      '<div class="ch">' + avatar(r, o.compact ? 32 : 40) + '<div class="who"><b>' + esc(r.name) + "</b>" +
      (o.starsRight ? "" : stars(r.stars, 13)) + "</div>" + (o.starsRight ? stars(r.stars, 13) : gmark(22)) + "</div>" +
      '<p class="tx' + (o.noClamp ? "" : " cl") + '"' + (o.lines ? ' style="--cl:' + o.lines + '"' : "") + ">" + esc(r.text) + "</p>" +
      (o.noDate ? "" : '<time class="dt">' + date(r.date) + "</time>") +
      "</article>"
    );
  };

  // ─── Styles ───────────────────────────────────────────────────
  var CSS =
    ":host{all:initial;display:block;font-family:inherit}" +
    "*{box-sizing:border-box;margin:0}" +
    ".w{--bg:#fff;--card:#fff;--text:#221F1C;--muted:#6B6560;--line:#E7E3DE;--soft:#F6F4F1;container-type:inline-size;background:var(--bg);color:var(--text);font-size:15px;line-height:1.5;-webkit-font-smoothing:antialiased}" +
    ".w.dk{--bg:#141312;--card:#1E1C1A;--text:#F4F1ED;--muted:#B3ACA5;--line:#34302C;--soft:#262321}" +
    // theme "auto": follow the visitor's device, live.
    "@media (prefers-color-scheme:dark){.w.au{--bg:#141312;--card:#1E1C1A;--text:#F4F1ED;--muted:#B3ACA5;--line:#34302C;--soft:#262321}}" +
    ".in{max-width:1120px;margin:0 auto;padding:clamp(40px,6cqi,64px) clamp(20px,4cqi,48px);display:flex;flex-direction:column;gap:clamp(24px,4cqi,36px)}" +
    "a{color:inherit}" +
    ".stars{display:inline-flex;gap:2px;vertical-align:middle}.stars .on{fill:var(--accent)}.stars .off{fill:var(--line)}" +
    ".g{display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:50%;background:#fff;border:1px solid #E7E3DE}.g svg{width:62%;height:62%}" +
    ".av{display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:50%;color:#fff;font-weight:600;object-fit:cover;background:var(--soft)}" +
    ".mu{color:var(--muted)}" +
    ".btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:42px;min-width:44px;padding:0 18px;border-radius:8px;font:inherit;font-size:14px;font-weight:600;text-decoration:none;cursor:pointer;border:1px solid transparent;white-space:nowrap}" +
    ".pri{background:var(--accent);color:var(--on)}.pri:hover{filter:brightness(.95)}" +
    ".sec{background:var(--card);color:var(--text);border-color:var(--line)}.sec:hover{background:var(--soft)}" +
    ".ib{width:44px;height:44px;padding:0;border-radius:8px}" +
    ".lnk{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600;text-decoration:none}.lnk:hover{text-decoration:underline}" +
    "button:focus-visible,a:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}" +
    // Header
    ".hd{display:flex;align-items:flex-end;justify-content:space-between;gap:16px 24px;flex-wrap:wrap}.hd.ctr{justify-content:center;text-align:center}.hd.ctr .hd-l{align-items:center}" +
    ".hd-l{display:flex;flex-direction:column;gap:8px}" +
    ".src{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--muted)}" +
    ".t{font-size:36px;line-height:1.15;font-weight:700;letter-spacing:-.025em;color:var(--text)}" +
    ".sum{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:16px}.sum b{font-size:18px}" +
    "@container (max-width:599px){.t{font-size:28px}}" +
    // Card
    ".card{display:flex;flex-direction:column;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:24px}" +
    ".ch{display:flex;align-items:center;gap:12px}.who{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}.who b{font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".tx{font-size:15px;line-height:1.6;white-space:pre-line}.dt{margin-top:auto;font-size:13px;color:var(--muted)}" +
    ".card.cmp{padding:20px;gap:10px}.card.cmp .tx{font-size:14px}.mr .tx{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}" +
    // 1 Carousel
    ".trk{display:flex;gap:20px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px}.trk::-webkit-scrollbar{display:none}" +
    ".trk>.card{flex:0 0 calc((100% - 40px)/3);scroll-snap-align:start}" +
    "@container (max-width:900px){.trk>.card{flex-basis:calc((100% - 20px)/2)}}@container (max-width:599px){.trk>.card{flex-basis:86%}}" +
    ".ft{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.nav{display:flex;gap:10px}" +
    // 2 Masonry
    ".mas{columns:3;column-gap:20px}.mas>.card{break-inside:avoid;margin-bottom:20px}" +
    "@container (max-width:900px){.mas{columns:2}}@container (max-width:599px){.mas{columns:1}}.cen{display:flex;justify-content:center;gap:10px;flex-wrap:wrap}" +
    // 3 Big quote
    ".q{max-width:820px;margin:0 auto;display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center}" +
    ".ql{display:flex;align-items:center;gap:8px;font-size:14px}.qc{width:64px;height:64px;border-radius:50%;background:var(--accent);color:var(--on);display:flex;align-items:center;justify-content:center}" +
    ".qt{font-size:30px;line-height:1.4;font-weight:500;letter-spacing:-.01em;animation:fd .5s cubic-bezier(.32,.72,0,1)}@container (max-width:599px){.qt{font-size:22px}}" +
    ".qa{display:flex;align-items:center;gap:12px;text-align:left}.qa b{display:block;font-size:15px}.qn{display:flex;align-items:center;gap:16px;font-size:14px;color:var(--muted)}" +
    "@keyframes fd{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}" +
    // 4 Marquee
    ".mq{display:flex;flex-direction:column;gap:16px;margin:0 calc(-1*clamp(20px,4cqi,48px));-webkit-mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);overflow:hidden}" +
    ".mr{display:flex;gap:16px;width:max-content;animation:mq 48s linear infinite}.mr.rv{animation-duration:56s;animation-direction:reverse}.mq:hover .mr{animation-play-state:paused}" +
    ".mr .card{width:340px;flex:none}@keyframes mq{to{transform:translateX(calc(-50% - 8px))}}" +
    // 5 Badge
    ".bd{position:fixed;bottom:20px;z-index:2147483000;display:flex;flex-direction:column;gap:12px;align-items:flex-start;font-family:inherit}.bd.r{right:20px;align-items:flex-end}.bd.l{left:20px}" +
    ".pill{display:flex;align-items:center;gap:10px;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:8px 16px 8px 8px;font:inherit;font-size:15px;cursor:pointer;box-shadow:0 8px 28px rgba(34,31,28,.14)}" +
    ".pn{width:380px;max-height:440px;display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:0 18px 48px rgba(34,31,28,.18)}.pn[hidden]{display:none}" +
    ".ph{display:flex;justify-content:space-between;gap:12px;padding:20px;border-bottom:1px solid var(--line)}.ph .big{font-size:28px;font-weight:700;margin-right:6px}" +
    ".pl{overflow-y:auto;flex:1}.pi{padding:16px 20px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:6px;font-size:14px}.pi .row{display:flex;align-items:center;gap:10px}.pi .row b{flex:1}" +
    ".pf{padding:12px 16px}.pf .btn{width:100%}.x{width:36px;height:36px;border-radius:8px;border:0;background:var(--soft);color:var(--text);cursor:pointer;font-size:18px;line-height:1}" +
    "@media (max-width:599px){.pn{position:fixed;left:0;right:0;bottom:0;width:auto;max-height:78vh;border-radius:16px 16px 0 0}.pill .lg{display:none}}@media (min-width:600px){.pill .sh{display:none}}" +
    // 6 Summary
    ".sg{display:grid;grid-template-columns:320px 1fr;gap:48px;align-items:start}@container (max-width:820px){.sg{grid-template-columns:1fr;gap:28px}}" +
    ".sb{background:var(--soft);border-radius:12px;padding:28px;display:flex;flex-direction:column;gap:16px}.sb .bg{font-size:64px;font-weight:700;line-height:1;letter-spacing:-.03em}" +
    ".bars{display:flex;flex-direction:column;gap:8px;font-size:13px;color:var(--muted)}.bar{display:grid;grid-template-columns:26px 1fr 34px;align-items:center;gap:8px}.bar span:last-child{text-align:right}" +
    ".tr{height:6px;border-radius:3px;background:var(--line);overflow:hidden}.tr i{display:block;height:100%;background:var(--accent);border-radius:3px}" +
    ".sb .btn{width:100%}.sl{display:flex;flex-direction:column}.si{display:flex;flex-direction:column;gap:12px;padding:20px 0;border-bottom:1px solid var(--line)}.si:first-child{padding-top:0}.si .meta{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)}" +
    // 7 Bubbles
    ".th{max-width:760px;display:flex;flex-direction:column;gap:20px}.bu{display:flex;flex-direction:column;gap:6px;max-width:80%;align-self:flex-start}.bu.rp{align-self:flex-end;align-items:flex-end}" +
    ".bl{font-size:13px;color:var(--muted);padding:0 6px}.bb{background:var(--soft);border-radius:14px 14px 14px 4px;padding:14px 18px;display:flex;flex-direction:column;gap:8px}.rp .bb{background:var(--accent);color:var(--on);border-radius:14px 14px 4px 14px}" +
    "@container (max-width:599px){.bu{max-width:92%}}" +
    // 8 Spotlight
    ".sp{display:grid;grid-template-columns:1.25fr 1fr;gap:20px}@container (max-width:820px){.sp{grid-template-columns:1fr}}" +
    ".spot{background:var(--accent);color:var(--on);border-radius:12px;padding:36px;display:flex;flex-direction:column;gap:24px}.spot .tx{font-size:28px;line-height:1.4;font-weight:600;letter-spacing:-.01em}" +
    ".spot .stars .on{fill:currentColor}.spot .stars .off{fill:currentColor;opacity:.3}.spot .who b{font-size:16px}.sm{display:flex;flex-direction:column;gap:20px}" +
    
    "@container (max-width:820px){.spot{padding:24px}.spot .tx{font-size:18px;--cl:5}}" +
    // 9 Strip
    ".st{display:flex;align-items:center;gap:20px;border:1px solid var(--line);border-radius:12px;background:var(--card);padding:14px 16px}.st .rt{display:flex;align-items:center;gap:10px;white-space:nowrap}.st .rt b{font-size:18px}" +
    ".st .dv{width:1px;align-self:stretch;background:var(--line)}.st .sq{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;animation:fd .5s}" +
    "@container (max-width:599px){.st{flex-direction:column;align-items:stretch;gap:12px;padding:18px}.st .dv{display:none}.st .sq{white-space:normal;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}.st .btn{width:100%;height:44px}}" +
    ".mini{display:inline-flex;align-items:center;gap:10px;background:var(--soft);border-radius:8px;padding:8px 14px 8px 8px;font-size:15px}" +
    // 10 Photo cards
    ".pc{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}@container (max-width:900px){.pc{grid-template-columns:repeat(2,1fr)}}@container (max-width:599px){.pc{grid-template-columns:1fr}}" +
    ".pk{background:var(--soft);border-radius:12px;padding:28px 24px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center}" +
    ".pk .ring{border-radius:50%;padding:4px;box-shadow:0 0 0 3px var(--accent);background:var(--soft);margin:3px}.pk b{font-size:17px;font-weight:600}.pk .ft2{margin-top:auto;display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}" +
    // Long reviews: clamped, with Read more (wired by clampAll after render).
    ".cl{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--cl,6);overflow:hidden}.cl.op{display:block;overflow:visible}" +
    ".more{align-self:flex-start;background:none;border:0;padding:0;margin-top:-6px;font:inherit;font-size:14px;font-weight:600;color:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}" +
    ".pk .more,.q .more{align-self:center}.spot .more{color:var(--on)}" +
    "@media (prefers-reduced-motion:reduce){.mr,.qt,.st .sq{animation:none}}";

  // ─── Layouts: html + wiring ───────────────────────────────────
  var LAYOUTS = {
    carousel: function (p) {
      return (
        header(p) +
        '<div class="trk" tabindex="0" aria-label="Reviews">' + p.reviews.map(function (r) { return card(r); }).join("") + "</div>" +
        '<div class="ft">' + seeAll(p, "See all " + num(total(p)) + " reviews on Google") +
        '<div class="nav"><button class="btn sec ib" data-go="-1" aria-label="Previous reviews">' + ARROW(-1) + '</button><button class="btn pri ib" data-go="1" aria-label="Next reviews">' + ARROW(1) + "</button></div></div>"
      );
    },
    masonry: function (p) {
      return header(p) + '<div class="mas">' + p.reviews.map(function (r) { return card(r); }).join("") + '</div><div class="cen">' + seeAll(p, "Read all " + num(total(p)) + " reviews on Google") + "</div>";
    },
    quote: function (p) {
      return '<div class="q" data-quote></div>';
    },
    marquee: function (p) {
      var half = Math.ceil(p.reviews.length / 2);
      var row = function (list, rv) {
        // Enough cards to fill a wide screen before the loop repeats.
        while (list.length && list.length < 6) list = list.concat(list);
        var cards = list.map(function (r) { return card(r, { compact: true, starsRight: true, noDate: true, noClamp: true }); }).join("");
        return '<div class="mr' + (rv ? " rv" : "") + '">' + cards + '<span style="display:contents" aria-hidden="true">' + cards + "</span></div>";
      };
      var a = p.reviews.slice(0, half), b = p.reviews.slice(half);
      return (
        header(p, { center: true, button: false }) +
        '<div class="mq">' + row(a.length ? a : p.reviews) + row(b.length ? b : p.reviews, true) + "</div>" +
        '<div class="cen">' + write(p) + link(p.summary.mapsUrl, "Read all on Google") + "</div>"
      );
    },
    summary: function (p) {
      var max = Math.max.apply(null, p.stars) || 1;
      var bars = p.stars.map(function (n, i) {
        return '<div class="bar"><span>' + (5 - i) + '★</span><span class="tr"><i style="width:' + Math.round((n / max) * 100) + '%"></i></span><span>' + n + "</span></div>";
      }).join("");
      var items = p.reviews.map(function (r, i) {
        return '<div class="si"' + (i >= 4 ? " hidden" : "") + '><div class="ch">' + avatar(r, 40) + '<div class="who"><b>' + esc(r.name) + '</b><span class="meta">' + stars(r.stars, 12) + date(r.date) + '</span></div></div><p class="tx cl">' + esc(r.text) + "</p></div>";
      }).join("");
      return (
        '<h2 class="t">' + esc(p.settings.title) + "</h2>" +
        '<div class="sg"><div class="sb"><div class="src">' + gmark(20) + "Google reviews</div>" +
        '<div style="display:flex;align-items:center;gap:12px"><span class="bg">' + rating(p.summary) + "</span><span>" + stars(Math.round(p.summary.rating || 5), 16) + '<br><span class="mu" style="font-size:13px">' + num(total(p)) + " reviews</span></span></div>" +
        '<div class="bars">' + bars + "</div>" + write(p) + link(p.summary.mapsUrl, "See all on Google") + "</div>" +
        '<div><div class="sl">' + items + "</div>" + (p.reviews.length > 4 ? '<button class="btn sec" data-more style="margin-top:20px">Show more reviews</button>' : "") + "</div></div>"
      );
    },
    bubbles: function (p) {
      var name = p.summary.name || "We";
      var out = p.reviews.map(function (r) {
        var b = '<div class="bu"><span class="bl">' + esc(r.name) + " · " + date(r.date, true) + '</span><div class="bb">' + stars(r.stars, 12) + '<p class="tx cl">' + esc(r.text) + "</p></div></div>";
        if (r.reply) b += '<div class="bu rp"><span class="bl">' + esc(name) + ' replied</span><div class="bb"><p class="tx cl" style="--cl:4">' + esc(r.reply) + "</p></div></div>";
        return b;
      }).join("");
      return header(p) + '<div class="th">' + out + "</div>";
    },
    spotlight: function (p) {
      var r = p.reviews[0];
      return (
        header(p) +
        '<div class="sp"><article class="spot">' + QUOTE + '<p class="tx cl" style="--cl:7">' + esc(r.text) + '</p><div class="ch">' + avatar(r, 44) + '<div class="who"><b>' + esc(r.name) + "</b>" + stars(r.stars, 14) + "</div></div></article>" +
        '<div class="sm">' + p.reviews.slice(1, 4).map(function (x) { return card(x, { compact: true, starsRight: true, noDate: true, lines: 3 }); }).join("") + "</div></div>"
      );
    },
    strip: function (p) {
      return (
        '<div class="st">' + '<div class="rt">' + gmark(28) + "<b>" + rating(p.summary) + "</b>" + stars(Math.round(p.summary.rating || 5), 14) + '<span class="mu">' + num(total(p)) + " reviews</span></div>" +
        '<span class="dv"></span><p class="sq" data-strip></p>' + link(p.summary.mapsUrl, "Read all " + ARROW(1), "btn pri") + "</div>"
      );
    },
    "photo-cards": function (p) {
      return (
        header(p, { center: true }) +
        '<div class="pc">' + p.reviews.map(function (r) {
          return '<article class="pk"><span class="ring">' + avatar(r, 88) + "</span><b>" + esc(r.name) + "</b>" + stars(r.stars, 16) + '<p class="tx cl">“' + esc(r.text) + '”</p><span class="ft2">' + gmark(16) + date(r.date) + "</span></article>";
        }).join("") + "</div>"
      );
    },
  };

  // Behaviour after the html is in place. Returns a cleanup (timers).
  var WIRE = {
    carousel: function (root) {
      var trk = root.querySelector(".trk");
      root.querySelectorAll("[data-go]").forEach(function (b) {
        b.onclick = function () { trk.scrollBy({ left: +b.getAttribute("data-go") * trk.clientWidth * 0.9, behavior: REDUCED ? "auto" : "smooth" }); };
      });
      trk.onkeydown = function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") trk.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * trk.clientWidth * 0.9 });
      };
    },
    quote: function (root, p) {
      var box = root.querySelector("[data-quote]");
      var i = 0, timer = 0, hover = false;
      var draw = function () {
        var r = p.reviews[i];
        box.innerHTML =
          '<div class="ql">' + gmark(22) + "<b>" + rating(p.summary) + "</b>" + stars(Math.round(p.summary.rating || 5), 14) + '<span class="mu">' + num(total(p)) + " Google reviews</span></div>" +
          '<div class="qc">' + QUOTE + "</div>" + '<p class="qt tx cl" style="--cl:5" aria-live="polite">“' + esc(r.text) + "”</p>" +
          '<div class="qa">' + avatar(r, 44) + "<div><b>" + esc(r.name) + "</b>" + stars(r.stars, 13) + "</div></div>" +
          (p.reviews.length > 1
            ? '<div class="qn"><button class="btn sec ib" data-q="-1" aria-label="Previous review">' + ARROW(-1) + "</button><span>" + (i + 1) + " / " + p.reviews.length + '</span><button class="btn sec ib" data-q="1" aria-label="Next review">' + ARROW(1) + "</button></div>"
            : "");
        box.querySelectorAll("[data-q]").forEach(function (b) {
          b.onclick = function () { go(+b.getAttribute("data-q")); };
        });
        clampAll(box);
      };
      var go = function (d) { i = (i + d + p.reviews.length) % p.reviews.length; draw(); };
      draw();
      box.onmouseenter = function () { hover = true; };
      box.onmouseleave = function () { hover = false; };
      if (!REDUCED && p.reviews.length > 1) timer = setInterval(function () { if (!hover) go(1); }, 6000);
      return function () { clearInterval(timer); };
    },
    summary: function (root) {
      var more = root.querySelector("[data-more]");
      if (!more) return;
      more.onclick = function () {
        var hidden = root.querySelectorAll(".si[hidden]");
        for (var k = 0; k < Math.min(4, hidden.length); k++) hidden[k].removeAttribute("hidden");
        if (hidden.length <= 4) more.remove();
        clampAll(root);
      };
    },
    strip: function (root, p) {
      var el = root.querySelector("[data-strip]");
      var i = 0, timer = 0;
      var draw = function () {
        el.textContent = "“" + p.reviews[i].text + "”";
        el.style.animation = "none";
        void el.offsetWidth;
        el.style.animation = "";
      };
      draw();
      if (!REDUCED && p.reviews.length > 1) timer = setInterval(function () { i = (i + 1) % p.reviews.length; draw(); }, 4500);
      return function () { clearInterval(timer); };
    },
  };

  // Read more under every clamped text that actually overflows.
  var clampAll = function (root) {
    requestAnimationFrame(function () {
      root.querySelectorAll(".cl").forEach(function (el) {
        var next = el.nextElementSibling;
        if (next && next.classList.contains("more")) return;
        if (el.scrollHeight <= el.clientHeight + 2) return;
        var b = document.createElement("button");
        b.type = "button";
        b.className = "more";
        b.textContent = "Read more";
        b.setAttribute("aria-expanded", "false");
        b.onclick = function () {
          var open = el.classList.toggle("op");
          b.textContent = open ? "Show less" : "Read more";
          b.setAttribute("aria-expanded", String(open));
        };
        el.insertAdjacentElement("afterend", b);
      });
    });
  };

  var themeClass = function (s) { return s.theme === "dark" || s.dark === true ? " dk" : s.theme === "auto" ? " au" : ""; };

  var vars = function (s) {
    return "--accent:" + s.accent + ";--on:" + onAccent(s.accent);
  };

  // ─── Badge (fixed on the page, once) ──────────────────────────
  var badge = null;
  var renderBadge = function (p) {
    if (!badge) {
      var host = document.createElement("div");
      host.setAttribute("data-ah-reviews-badge", "");
      document.body.appendChild(host);
      badge = host.attachShadow({ mode: "open" });
    }
    var s = p.settings;
    var list = p.reviews.map(function (r) {
      return '<div class="pi"><div class="row">' + avatar(r, 28) + "<b>" + esc(r.name) + '</b><span class="mu" style="font-size:13px">' + date(r.date, true) + "</span></div>" + stars(r.stars, 12) + '<p class="tx cl" style="font-size:14px;--cl:5">' + esc(r.text) + "</p></div>";
    }).join("");
    badge.innerHTML =
      "<style>" + CSS + '</style><div class="w' + themeClass(s) + '" style="' + vars(s) + ';background:none">' +
      '<div class="bd ' + (s.badgeSide === "right" ? "r" : "l") + '">' +
      '<div class="pn" role="dialog" aria-label="Google reviews" hidden><div class="ph"><div><div class="src">' + gmark(20) + "Google reviews</div>" +
      '<div style="margin-top:6px"><span class="big">' + rating(p.summary) + "</span>" + stars(Math.round(p.summary.rating || 5), 16) + '</div><div class="mu" style="font-size:13px;margin-top:4px">Based on ' + num(total(p)) + " reviews</div></div>" +
      '<button class="x" aria-label="Close">×</button></div><div class="pl">' + list + '</div><div class="pf">' + write(p) + "</div></div>" +
      '<button class="pill" aria-expanded="false">' + gmark(32) + "<b>" + rating(p.summary) + "</b>" + stars(Math.round(p.summary.rating || 5), 14) +
      '<span class="mu lg">' + num(total(p)) + ' reviews</span><span class="mu sh">(' + num(total(p)) + ")</span></button></div></div>";
    var pill = badge.querySelector(".pill"), pn = badge.querySelector(".pn");
    var set = function (open) {
      pn.hidden = !open;
      pill.setAttribute("aria-expanded", String(open));
      if (open) badge.querySelector(".x").focus();
      else pill.focus();
    };
    pill.onclick = function () { set(pn.hidden); clampAll(pn); };
    badge.querySelector(".x").onclick = function () { set(false); };
    pn.onkeydown = function (e) { if (e.key === "Escape") set(false); };
    if (PREVIEW) { pn.hidden = false; pill.setAttribute("aria-expanded", "true"); clampAll(pn); }
  };

  // ─── Mount every placement ────────────────────────────────────
  var cleanups = [];
  var render = function (p) {
    cleanups.forEach(function (f) { if (f) f(); });
    cleanups = [];
    var empty = !p || !p.reviews || !p.reviews.length;
    var usedBadge = false;
    document.querySelectorAll("[data-ah-reviews]").forEach(function (el) {
      var root = el.shadowRoot || el.attachShadow({ mode: "open" });
      var layout = el.getAttribute("data-layout") || (p && p.settings.layout) || "carousel";
      if (empty || !LAYOUTS[layout] && layout !== "badge" && layout !== "strip-mini") { root.innerHTML = ""; return; }
      if (layout === "badge") { usedBadge = true; root.innerHTML = ""; return; }
      var s = p.settings;
      var inner = layout === "strip-mini"
        ? '<span class="mini">' + gmark(26) + stars(Math.round(p.summary.rating || 5), 14) + "<span><b>" + rating(p.summary) + '</b> <span class="mu">from ' + num(total(p)) + " Google reviews</span></span></span>"
        : LAYOUTS[layout](p);
      root.innerHTML = "<style>" + CSS + '</style><div class="w' + themeClass(s) + '" style="' + vars(s) + '"><div class="in"' + (layout === "strip-mini" ? ' style="padding:0"' : "") + ">" + inner + "</div></div>";
      if (WIRE[layout]) cleanups.push(WIRE[layout](root, p));
      clampAll(root);
    });
    if (!empty && usedBadge) renderBadge(p);
    else if (badge) badge.innerHTML = "";
  };

  if (PREVIEW) {
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (d && d.type === "ahreviews:config") render(d.payload);
    });
    (window.parent || window).postMessage({ type: "ahreviews:ready" }, "*");
    return;
  }

  var load = function () {
    fetch(API + "/api/agency/reviews-widget/" + encodeURIComponent(KEY), { credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (p) {
        window.ahReviews = p;
        render(p);
      })
      .catch(function () {});
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
  // Astro view transitions swap the page body: render into the new placements.
  document.addEventListener("astro:after-swap", function () { if (window.ahReviews) render(window.ahReviews); });
})();
