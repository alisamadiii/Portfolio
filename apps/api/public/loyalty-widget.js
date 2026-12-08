/*!
 * Loyalty card sign-up form. Renders the form the client designed in Client
 * Hub (Loyalty → Sign-up form) into every <div data-ah-loyalty> on the page.
 *
 *   <div data-ah-loyalty></div>
 *   <script src="https://api.alisamadii.com/loyalty-widget.js" data-key="PROJECT_ID" defer></script>
 *
 * data-mode="button" renders a "Get my card" button that opens the form in a
 * dialog instead; data-mode="page" is the hub's hosted page (goes straight to
 * the card after joining). Shadow DOM, inherits the host font. One primary
 * color drives the button and highlights; text on it is ink or white,
 * whichever contrasts more. Joining saves the customer under the project and
 * returns their card link; an email already on the card gets the emailed
 * 6-digit code instead.
 * data-preview="1" (the hub's live preview): no network, renders each
 * {type:"ahloyalty:config", config} posted to the window.
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script) return;
  var KEY = script.getAttribute("data-key") || "";
  var PREVIEW = script.getAttribute("data-preview") === "1";
  var MODE = script.getAttribute("data-mode") || "inline";
  var API = (script.getAttribute("data-api") || new URL(script.src).origin).replace(/\/$/, "");
  if (!KEY && !PREVIEW) return;
  if (window.__ahLoyaltyMounted) return;
  window.__ahLoyaltyMounted = true;

  var INK = "#221F1C";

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
  // Ink or white on a color, whichever has more contrast (same as lib/loyalty/shared.ts).
  var onAccent = function (hex) {
    var l = lum(hex);
    return (l + 0.05) / (lum(INK) + 0.05) >= 1.05 / (l + 0.05) ? INK : "#FFFFFF";
  };

  // Stamp icons, 24×24, same as STAMP_ICON_SVG in lib/loyalty/shared.ts.
  var ICONS = {
    star: '<path fill="currentColor" d="M12 2.5l2.9 5.9 6.6 1-4.8 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.5 9.4l6.6-1z"/>',
    heart: '<path fill="currentColor" d="M12 20.5s-8-4.9-8-10.6C4 7 6.1 5 8.6 5c1.5 0 2.7.8 3.4 1.9C12.7 5.8 13.9 5 15.4 5 17.9 5 20 7 20 9.9c0 5.7-8 10.6-8 10.6z"/>',
    coffee: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v2M12 3v2"/></g>',
    scissors: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.2 8.2L20 20M8.2 15.8L20 4"/></g>',
    check: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/>',
    paw: '<g fill="currentColor"><ellipse cx="12" cy="16.5" rx="5" ry="4"/><circle cx="5.5" cy="10.5" r="2.2"/><circle cx="18.5" cy="10.5" r="2.2"/><circle cx="9" cy="6" r="2.2"/><circle cx="15" cy="6" r="2.2"/></g>',
  };

  var CSS =
    ":host{all:initial;display:block;font-family:inherit}" +
    "*{box-sizing:border-box;font-family:inherit}" +
    ".w{--bg:#fff;--tx:#221F1C;--mu:#6B6560;--ln:#E7E2DC;--fl:#F7F4F0;color:var(--tx);font-size:15px;line-height:1.45;-webkit-font-smoothing:antialiased}" +
    ".w.dk{--bg:#1C1A18;--tx:#F5F2EE;--mu:#A8A19A;--ln:#34302C;--fl:#262320}" +
    "@media (prefers-color-scheme:dark){.w.au{--bg:#1C1A18;--tx:#F5F2EE;--mu:#A8A19A;--ln:#34302C;--fl:#262320}}" +
    ".panel{background:var(--bg);border:1px solid var(--ln);border-radius:16px;padding:24px;max-width:440px;margin:0 auto}" +
    ".page .panel{border:0;max-width:420px;padding:28px 20px}" +
    ".head{display:flex;align-items:center;gap:12px;margin-bottom:18px}" +
    ".logo{width:44px;height:44px;border-radius:12px;object-fit:contain;background:#fff;border:1px solid var(--ln);padding:3px;flex:none}" +
    ".lt{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px;flex:none}" +
    ".bn{font-weight:600;font-size:14px;color:var(--mu)}" +
    "h2{margin:0 0 6px;font-size:22px;line-height:1.2;font-weight:700;letter-spacing:-.01em}" +
    "p{margin:0}.sub{color:var(--mu);font-size:14px;margin-bottom:18px}" +
    ".card{border-radius:12px;padding:16px;margin-bottom:20px}" +
    ".card .cn{font-weight:600;font-size:14px;display:flex;justify-content:space-between;gap:8px}" +
    ".grid{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}" +
    ".st{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center}" +
    ".st svg{width:15px;height:15px}" +
    ".st.e{border:2px dashed currentColor;opacity:.4}" +
    ".rw{margin-top:12px;font-size:13px;opacity:.85}" +
    "label{display:block;font-size:13px;font-weight:600;margin:0 0 6px}" +
    ".f{margin-bottom:14px}" +
    "input{width:100%;height:44px;border-radius:8px;border:1px solid var(--ln);background:var(--bg);color:var(--tx);padding:0 12px;font-size:16px;outline:none}" +
    "input:focus{border-color:var(--ac);box-shadow:0 0 0 3px color-mix(in srgb,var(--ac) 25%,transparent)}" +
    ".opt{font-weight:400;color:var(--mu)}" +
    ".btn{width:100%;height:46px;border:0;border-radius:8px;background:var(--ac);color:var(--on);font-size:15px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none}" +
    ".btn[disabled]{opacity:.6;cursor:default}" +
    ".lk{background:none;border:0;padding:0;color:var(--tx);text-decoration:underline;text-underline-offset:3px;font-size:14px;cursor:pointer}" +
    ".alt{margin-top:14px;text-align:center;font-size:14px;color:var(--mu)}" +
    ".err{color:#C0392B;font-size:13px;margin:-4px 0 12px}" +
    ".pw{margin-top:16px;text-align:center;font-size:12px;color:var(--mu)}" +
    ".hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}" +
    ".ok{width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 14px}" +
    ".ok svg{width:26px;height:26px}.c{text-align:center}" +
    ".launch{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 18px;border:0;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer}" +
    ".ov{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;z-index:2147483000}" +
    ".ov .panel{width:100%;max-height:calc(100dvh - 32px);overflow:auto;position:relative}" +
    ".x{position:absolute;top:10px;right:10px;width:34px;height:34px;border-radius:8px;border:0;background:transparent;color:var(--mu);font-size:22px;cursor:pointer}";

  // ─── State ────────────────────────────────────────────────────
  var cfg = null;
  var view = "form";
  var email = "";
  var error = "";
  var busy = false;
  var cardLink = "";
  var hosts = [];
  var open = false;

  var post = function (path, body) {
    return fetch(API + "/api/loyalty/" + encodeURIComponent(KEY) + path, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; });
    });
  };

  var themeClass = function () { return cfg.theme === "dark" ? " dk" : cfg.theme === "auto" ? " au" : ""; };
  var vars = function () { return "--ac:" + esc(cfg.accent) + ";--on:" + onAccent(cfg.accent); };

  var head = function () {
    var mark = cfg.logoUrl
      ? '<img class="logo" src="' + esc(cfg.logoUrl) + '" alt="">'
      : '<span class="lt" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '">' + esc((cfg.businessName || "?").charAt(0).toUpperCase()) + "</span>";
    return '<div class="head">' + mark + '<span class="bn">' + esc(cfg.businessName) + "</span></div>";
  };

  var miniCard = function () {
    var c = cfg.card;
    var fg = onAccent(c.color);
    var stamps = "";
    var shown = Math.min(c.stampsRequired, 20);
    for (var i = 0; i < shown; i++) {
      stamps += i < 2
        ? '<span class="st" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '"><svg viewBox="0 0 24 24">' + (ICONS[c.stampIcon] || ICONS.star) + "</svg></span>"
        : '<span class="st e"></span>';
    }
    return '<div class="card" style="background:' + esc(c.color) + ";color:" + fg + '"><div class="cn"><span>' + esc(c.name) + "</span><span>2/" + c.stampsRequired + '</span></div><div class="grid">' + stamps + '</div><div class="rw">Reward: ' + esc(c.rewardText) + "</div></div>";
  };

  var errLine = function () { return error ? '<p class="err" role="alert">' + esc(error) + "</p>" : ""; };
  var powered = function () { return cfg.poweredBy ? '<p class="pw">Powered by Ali Samadi Agency</p>' : ""; };

  var body = function () {
    if (!cfg.enabled) {
      return head() + "<h2>Rewards are paused</h2><p class=\"sub\">Ask the team at " + esc(cfg.businessName) + " about the loyalty card.</p>";
    }
    if (view === "done") {
      return '<div class="c"><span class="ok" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '"><svg viewBox="0 0 24 24">' + ICONS.check + "</svg></span><h2>Your card is ready</h2><p class=\"sub\">" + (cfg.googleWallet ? "Open it and add it to Apple Wallet or Google Wallet." : "Open it and add it to Apple Wallet, or keep it on your phone.") + " Show it on every visit for a stamp.</p>" +
        '<a class="btn" href="' + esc(cardLink || "#") + '" target="_blank" rel="noopener">Open my card</a></div>';
    }
    if (view === "exists") {
      return head() + "<h2>You already have a card</h2><p class=\"sub\">We can email a 6-digit code to " + esc(email) + " to open it.</p>" + errLine() +
        '<button class="btn" data-a="send"' + (busy ? " disabled" : "") + ">Email me a code</button>" +
        '<p class="alt"><button class="lk" data-a="back">Use another email</button></p>';
    }
    if (view === "ask") {
      return head() + "<h2>Get your card back</h2><p class=\"sub\">Enter the email you joined with. We'll send you a 6-digit code.</p>" + errLine() +
        '<form data-f="ask"><div class="f"><label for="e">Email</label><input id="e" name="email" type="email" autocomplete="email" required value="' + esc(email) + '"></div>' +
        '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">Email me a code</button></form>" +
        '<p class="alt"><button class="lk" data-a="back">New here? Get a card</button></p>';
    }
    if (view === "code") {
      return head() + "<h2>Check your email</h2><p class=\"sub\">If " + esc(email) + " has a card, a code is on its way. It's valid for 10 minutes.</p>" + errLine() +
        '<form data-f="code"><div class="f"><label for="c">6-digit code</label><input id="c" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></div>' +
        '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">Open my card</button></form>" +
        '<p class="alt"><button class="lk" data-a="ask">Send a new code</button></p>';
    }
    if (cfg.full) {
      return head() + "<h2>" + esc(cfg.heading) + '</h2><p class="sub">New sign-ups are closed right now. Ask staff at ' + esc(cfg.businessName) + ".</p>" +
        '<p class="alt"><button class="lk" data-a="ask">Already have a card?</button></p>';
    }
    return head() + "<h2>" + esc(cfg.heading) + '</h2><p class="sub">' + esc(cfg.subheading) + "</p>" + miniCard() + errLine() +
      '<form data-f="join"><div class="f"><label for="n">Name</label><input id="n" name="name" autocomplete="name" required maxlength="80"></div>' +
      '<div class="f"><label for="e">Email</label><input id="e" name="email" type="email" autocomplete="email" required maxlength="200" value="' + esc(email) + '"></div>' +
      (cfg.showPhone ? '<div class="f"><label for="p">Phone <span class="opt">· optional</span></label><input id="p" name="phone" type="tel" autocomplete="tel" maxlength="40"></div>' : "") +
      (cfg.showBirthday ? '<div class="f"><label for="b">Birthday <span class="opt">· optional</span></label><input id="b" name="birthday" type="date"></div>' : "") +
      '<input class="hp" name="hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">" + esc(busy ? "One moment…" : cfg.buttonLabel) + "</button></form>" +
      '<p class="alt"><button class="lk" data-a="ask">Already have a card?</button></p>';
  };

  var panel = function () { return '<div class="panel" role="' + (MODE === "button" ? "dialog" : "region") + '" aria-label="' + esc(cfg.businessName) + ' loyalty card">' + (MODE === "button" ? '<button class="x" data-a="close" aria-label="Close">×</button>' : "") + body() + powered() + "</div>"; };

  var render = function () {
    if (!cfg) return;
    hosts.forEach(function (root) {
      var cls = "w" + themeClass() + (MODE === "page" ? " page" : "");
      var inner;
      if (MODE === "button") {
        inner = '<button class="launch" data-a="open" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '">' + esc(cfg.buttonLabel) + "</button>" + (open ? '<div class="ov" data-a="ov">' + panel() + "</div>" : "");
      } else {
        inner = panel();
      }
      root.innerHTML = "<style>" + CSS + '</style><div class="' + cls + '" style="' + vars() + '">' + inner + "</div>";
    });
  };

  var go = function (next, err) { view = next; error = err || ""; busy = false; render(); };

  var askCode = function () {
    if (PREVIEW) return go("code");
    busy = true; error = ""; render();
    post("/code", { email: email }).then(function (r) { go(r.__status === 200 ? "code" : "ask", r.error); }).catch(function () { go("ask", "No connection. Try again."); });
  };

  var submit = function (kind, form) {
    var data = {};
    new FormData(form).forEach(function (v, k) { data[k] = String(v); });
    if (data.email) email = data.email.trim();
    if (kind === "ask") return askCode();
    if (PREVIEW) { if (kind === "join") { cardLink = "#"; go("done"); } return; }
    busy = true; error = ""; render();
    if (kind === "join") {
      data.pageUrl = location.href;
      post("/join", data).then(function (r) {
        if (r.status === "joined") {
          cardLink = r.cardUrl;
          if (MODE === "page") { location.href = r.cardUrl; return; }
          return go("done");
        }
        if (r.status === "exists") return go("exists");
        if (r.status === "full") { cfg.full = true; return go("form"); }
        if (r.status === "off") { cfg.enabled = false; return go("form"); }
        go("form", r.error || "Something went wrong. Try again.");
      }).catch(function () { go("form", "No connection. Try again."); });
    } else if (kind === "code") {
      post("/verify", { email: email, code: (data.code || "").trim() }).then(function (r) {
        if (r.cardUrl) { cardLink = r.cardUrl; if (MODE === "page") { location.href = r.cardUrl; return; } return go("done"); }
        go("code", r.error || "That code didn't work.");
      }).catch(function () { go("code", "No connection. Try again."); });
    }
  };

  var wire = function (root) {
    root.addEventListener("submit", function (e) {
      var f = e.target.closest && e.target.closest("form[data-f]");
      if (!f) return;
      e.preventDefault();
      if (!busy) submit(f.getAttribute("data-f"), f);
    });
    root.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-a]");
      if (!t) return;
      var a = t.getAttribute("data-a");
      if (a === "ov" && e.target !== t) return;
      if (a === "open") { open = true; render(); }
      else if (a === "close" || a === "ov") { open = false; view = view === "done" ? "form" : view; render(); }
      else if (a === "back") go("form");
      else if (a === "ask") go("ask");
      else if (a === "send" && !busy) askCode();
    });
    root.addEventListener("keydown", function (e) { if (e.key === "Escape" && open) { open = false; render(); } });
  };

  var mount = function () {
    hosts = [];
    document.querySelectorAll("[data-ah-loyalty]").forEach(function (el) {
      var fresh = !el.shadowRoot;
      var root = el.shadowRoot || el.attachShadow({ mode: "open" });
      if (fresh) wire(root);
      hosts.push(root);
    });
    render();
  };

  if (PREVIEW) {
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (d && d.type === "ahloyalty:config") {
        cfg = d.config;
        if (d.view) view = d.view;
        if (MODE === "button") open = true;
        if (!hosts.length) mount(); else render();
      }
    });
    (window.parent || window).postMessage({ type: "ahloyalty:ready" }, "*");
    return;
  }

  var load = function () {
    fetch(API + "/api/loyalty/" + encodeURIComponent(KEY) + "/config", { credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) {
        if (!c) return;
        cfg = c;
        mount();
      })
      .catch(function () {});
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
  // Astro view transitions swap the page body: render into the new placements.
  document.addEventListener("astro:after-swap", function () { if (cfg) mount(); });
})();
