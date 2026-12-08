/*!
 * Loyalty card sign-up form. Renders the form the client designed in Client
 * Hub (Loyalty → Design) into every <div data-ah-loyalty> on the page.
 *
 *   <div data-ah-loyalty></div>
 *   <script src="https://api.alisamadii.com/loyalty-widget.js" data-key="PROJECT_ID" defer></script>
 *
 * data-mode="button" renders a "Get my card" button that opens the form in a
 * dialog instead; data-mode="page" is the hub's hosted sign-up page (full
 * screen, no panel border). Shadow DOM, inherits the host font. The stamp
 * color drives the button and filled stamps; text on any color is ink or
 * white, whichever contrasts more.
 *
 * After joining: confetti, "You're in", Add to Apple Wallet. The browser gets
 * no event when someone taps Add in the iPhone's sheet, so the form polls
 * /wallet-status (Apple's device registration flips it) for 20 s: Added, or
 * a "Didn't see it?" fallback. An email already on the card gets the emailed
 * 6-digit code instead.
 * data-preview="1" (the hub's live preview): no network, renders each
 * {type:"ahloyalty:config", config, view?} posted to the window.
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
  var CORAL = "#FC8464";
  var POLL_MS = 2000;
  var WAIT_MS = 20000;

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
  // Stamps per row (same as stampsPerRow): 4 up to 8, 5 for 10, 6 for 12.
  var perRow = function (n) { return n <= 4 ? n : n <= 8 ? 4 : Math.ceil(n / 2); };
  var firstName = function (n) { return String(n || "").trim().split(/\s+/)[0] || ""; };
  var reduced = function () { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
  // Apple Wallet opens .pkpass files on iPhone/iPad and in Safari on a Mac.
  var canWallet = function () {
    if (PREVIEW) return true;
    var ua = navigator.userAgent || "";
    var ios = /iP(hone|od|ad)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var macSafari = /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox|OPR/.test(ua);
    return ios || macSafari;
  };

  // Stamp icons, 24×24, same as STAMP_ICON_SVG in lib/loyalty/shared.ts.
  var ICONS = {
    star: '<path fill="currentColor" d="M12 2.5l2.9 5.9 6.6 1-4.8 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.5 9.4l6.6-1z"/>',
    heart: '<path fill="currentColor" d="M12 20.5s-8-4.9-8-10.6C4 7 6.1 5 8.6 5c1.5 0 2.7.8 3.4 1.9C12.7 5.8 13.9 5 15.4 5 17.9 5 20 7 20 9.9c0 5.7-8 10.6-8 10.6z"/>',
    coffee: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v2M12 3v2"/></g>',
    scissors: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.2 8.2L20 20M8.2 15.8L20 4"/></g>',
    check: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/>',
    wrench: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3.5 17.2a1.8 1.8 0 0 0 2.5 2.5l5.8-5.8a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.3-.4-.4-2.3z"/>',
    paw: '<g fill="currentColor"><ellipse cx="12" cy="16.5" rx="5" ry="4"/><circle cx="5.5" cy="10.5" r="2.2"/><circle cx="18.5" cy="10.5" r="2.2"/><circle cx="9" cy="6" r="2.2"/><circle cx="15" cy="6" r="2.2"/></g>',
  };
  var WALLET = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 10h18"/><path d="M16 15h2"/></g></svg>';
  var G =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  var CSS =
    ":host{all:initial;display:block;font-family:inherit}" +
    "*{box-sizing:border-box;font-family:inherit}" +
    ".w{--bg:#fff;--tx:#221F1C;--mu:#6B6560;--ln:#E7E2DC;--fl:#F7F4F0;color:var(--tx);font-size:15px;line-height:1.45;-webkit-font-smoothing:antialiased}" +
    ".w.dk{--bg:#1C1A18;--tx:#F5F2EE;--mu:#A8A19A;--ln:#34302C;--fl:#262320}" +
    "@media (prefers-color-scheme:dark){.w.au{--bg:#1C1A18;--tx:#F5F2EE;--mu:#A8A19A;--ln:#34302C;--fl:#262320}}" +
    ".panel{position:relative;background:var(--bg);border:1px solid var(--ln);border-radius:16px;padding:24px;max-width:440px;margin:0 auto;overflow:hidden}" +
    ".page .panel{border:0;max-width:440px;padding:28px 20px 36px}" +
    "@media (max-width:480px){.page .panel{border-radius:0;min-height:100dvh}}" +
    ".head{display:flex;align-items:center;gap:10px;margin-bottom:16px}" +
    ".tile{width:32px;height:32px;border-radius:9px;flex:none;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:9px;letter-spacing:.02em;background:#221F1C;color:#fff;overflow:hidden}" +
    ".tile img{width:100%;height:100%;object-fit:cover;border-radius:9px;display:block}" +
    ".bn{font-size:13px;color:var(--mu)}" +
    "h2{margin:0 0 6px;font-size:24px;line-height:1.2;font-weight:700;letter-spacing:-.015em}" +
    "p{margin:0}.sub{color:var(--mu);font-size:14px;margin-bottom:16px}" +
    ".card{position:relative;border-radius:14px;padding:16px;margin-bottom:16px;box-shadow:0 6px 18px rgba(34,31,28,.12)}" +
    ".ct{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}" +
    ".cs{text-align:right;line-height:1.15}.cs small{display:block;font-size:10px;opacity:.75}.cs b{font-size:18px}" +
    ".grid{display:grid;gap:8px;margin:14px 0 12px;width:max-content}" +
    ".st{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center}" +
    ".st svg{width:15px;height:15px}" +
    ".st.e{border:1.5px dashed currentColor;opacity:.5}" +
    ".cb{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;font-size:13px;line-height:1.2}" +
    ".cb small{display:block;font-size:10px;opacity:.75;margin-bottom:2px}.cb b{font-weight:600}.cb .r{text-align:right}" +
    ".added{position:absolute;top:-10px;right:10px;background:#E6F4EC;color:#1E7A45;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:600}" +
    "label{display:block;font-size:12px;font-weight:600;margin:0 0 5px;color:var(--mu)}" +
    ".f{margin-bottom:12px}" +
    "input{width:100%;height:46px;border-radius:8px;border:1px solid var(--ln);background:var(--bg);color:var(--tx);padding:0 12px;font-size:16px;outline:none}" +
    "input:focus{border-color:var(--ac);box-shadow:0 0 0 3px color-mix(in srgb,var(--ac) 25%,transparent)}" +
    ".opt{font-weight:400}" +
    ".btn{width:100%;height:48px;border:0;border-radius:8px;background:var(--ac);color:var(--on);font-size:16px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none}" +
    ".btn[disabled]{opacity:.6;cursor:default}" +
    ".btn.blk{background:#000;color:#fff}.btn svg{width:20px;height:20px}" +
    ".btn.out{background:var(--bg);color:var(--tx);border:1px solid var(--ln)}" +
    ".btn.out svg{width:18px;height:18px}" +
    ".stack{display:flex;flex-direction:column;gap:10px}" +
    ".lk{background:none;border:0;padding:0;color:var(--tx);text-decoration:underline;text-underline-offset:3px;font-size:14px;cursor:pointer}" +
    ".alt{margin-top:14px;text-align:center;font-size:14px;color:var(--mu)}" +
    ".err{color:#C0392B;font-size:13px;margin:-4px 0 12px}" +
    ".note{display:flex;gap:8px;background:#FDF6EA;color:#7A5A12;border-radius:10px;padding:12px 14px;font-size:14px;margin-bottom:14px}" +
    ".hint{background:var(--fl);border-radius:10px;padding:12px 14px;font-size:14px;color:var(--mu);margin-bottom:14px}" +
    ".pw{margin-top:16px;text-align:center;font-size:12px;color:var(--mu)}.pw a{color:inherit}" +
    ".hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}" +
    ".ok{width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:8px auto 14px;background:#E6F4EC;color:#1E7A45}" +
    ".ok svg{width:40px;height:40px}.c{text-align:center}" +
    ".launch{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 18px;border:0;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer}" +
    ".ov{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;z-index:2147483000}" +
    ".ov .panel{width:100%;max-height:calc(100dvh - 32px);overflow:auto}" +
    ".x{position:absolute;top:10px;right:10px;width:34px;height:34px;border-radius:8px;border:0;background:transparent;color:var(--mu);font-size:22px;cursor:pointer;z-index:2}" +
    "canvas.cf{position:absolute;left:0;top:0;width:100%;height:40%;pointer-events:none;z-index:1}";

  // ─── State ────────────────────────────────────────────────────
  var cfg = null;
  // form | exists | ask | code | signed | adding | added | nosignal
  var view = "form";
  var email = "";
  var name = "";
  var error = "";
  var busy = false;
  var member = null; // { cardUrl, passUrl, token }
  var hosts = [];
  var open = false;
  var pollTimer = null;
  var confetti = 0;

  var req = function (method, path, body) {
    return fetch(API + "/api/loyalty/" + encodeURIComponent(KEY) + path, {
      method: method,
      credentials: "omit",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; });
    });
  };

  var themeClass = function () { return cfg.theme === "dark" ? " dk" : cfg.theme === "auto" ? " au" : ""; };
  var vars = function () { return "--ac:" + esc(cfg.accent) + ";--on:" + onAccent(cfg.accent); };

  var tile = function () {
    if (cfg.logoUrl) return '<span class="tile"><img src="' + esc(cfg.logoUrl) + '" alt=""></span>';
    var letters = String(cfg.card.name || cfg.businessName || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "•";
    return '<span class="tile">' + esc(letters) + "</span>";
  };
  var head = function () { return '<div class="head">' + tile() + '<span class="bn">' + esc(cfg.businessName) + "</span></div>"; };

  var cardHtml = function (stamps, memberName, badge) {
    var c = cfg.card;
    var n = c.stampsRequired;
    var fg = onAccent(c.color);
    var out = "";
    for (var i = 0; i < n; i++) {
      out += i < stamps
        ? '<span class="st" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '"><svg viewBox="0 0 24 24">' + (ICONS[c.stampIcon] || ICONS.check) + "</svg></span>"
        : '<span class="st e"></span>';
    }
    return '<div class="card" style="background:' + esc(c.color) + ";color:" + fg + '">' + (badge ? '<span class="added">✓ Added</span>' : "") +
      '<div class="ct">' + tile() + '<span class="cs"><small>Stamps</small><b>' + Math.min(stamps, n) + "/" + n + "</b></span></div>" +
      '<div class="grid" style="grid-template-columns:repeat(' + perRow(n) + ',26px)">' + out + "</div>" +
      '<div class="cb"><span><small>Reward</small><b>' + esc(c.rewardText) + '</b></span><span class="r"><small>Member</small><b>' + esc(memberName) + "</b></span></div></div>";
  };

  var errLine = function () { return error ? '<p class="err" role="alert">' + esc(error) + "</p>" : ""; };
  // Always on: every customer sees who built it (Ali, 2026-12-08).
  var powered = function () { return '<p class="pw">Powered by <a href="https://www.alisamadii.com" target="_blank" rel="noopener">Ali Samadi Agency</a></p>'; };
  var who = function () { return firstName(name) || "You"; };
  var walletBtn = function (label) {
    return '<button class="btn blk" data-a="wallet"' + (view === "adding" ? " disabled" : "") + ">" + WALLET + esc(label) + "</button>";
  };
  var reviewBtn = function () {
    return cfg.reviewUrl ? '<a class="btn out" href="' + esc(cfg.reviewUrl) + '" target="_blank" rel="noopener">' + G + "Leave us a Google review</a>" : "";
  };
  var openCard = function (label) { return '<a class="lk" href="' + esc(member ? member.cardUrl : "#") + '" target="_blank" rel="noopener">' + esc(label) + "</a>"; };

  var body = function () {
    if (!cfg.enabled) {
      return head() + "<h2>Not taking new members right now</h2><p class=\"sub\">Ask the team at " + esc(cfg.businessName) + " about the loyalty card.</p>";
    }
    if (view === "signed" || view === "adding") {
      var wallet = canWallet();
      return head() + "<h2>You're in, " + esc(who()) + "!</h2><p class=\"sub\">" +
        (wallet ? "Your card is ready. Add it to Apple Wallet so it's always one tap away." : "Your card is ready. Open it and save the page to your home screen.") + "</p>" +
        cardHtml(0, who()) +
        (wallet
          ? walletBtn(view === "adding" ? "Adding to Wallet…" : "Add to Apple Wallet") + '<p class="alt">' + openCard("Open my card instead") + "</p>"
          : '<p class="hint">Tip: open your card, then Share → Add to Home Screen. Show it at the counter on every visit.</p><a class="btn" href="' + esc(member ? member.cardUrl : "#") + '" target="_blank" rel="noopener">Open my card</a>');
    }
    if (view === "added") {
      return '<div class="c"><span class="ok"><svg viewBox="0 0 24 24">' + ICONS.check + "</svg></span><h2>In your Wallet</h2><p class=\"sub\">Show it at the counter on your next visit. Stamps show up on the card by themselves.</p></div>" +
        cardHtml(0, who(), true) + '<div class="stack">' + reviewBtn() + '<p class="alt" style="margin-top:4px"><a class="lk" href="' + esc(member ? member.passUrl : "#") + '">Open in Wallet</a></p></div>';
    }
    if (view === "nosignal") {
      return head() + "<h2>You're in, " + esc(who()) + "!</h2><p class=\"sub\">Your card is ready. Add it to Apple Wallet so it's always one tap away.</p>" + cardHtml(0, who()) +
        '<p class="note">Didn\'t see it in Wallet? Tap the button again, or open your card here. It works the same at the counter.</p>' +
        '<div class="stack">' + walletBtn("Try again") + '<a class="btn out" href="' + esc(member ? member.cardUrl : "#") + '" target="_blank" rel="noopener">Open my card</a></div>';
    }
    if (view === "exists") {
      return head() + "<h2>You already have a card</h2><p class=\"sub\">We can email a 6-digit code to " + esc(email) + " to open it.</p>" + errLine() +
        '<button class="btn" data-a="send"' + (busy ? " disabled" : "") + ">Email me a code</button>" +
        '<p class="alt"><button class="lk" data-a="back">Use another email</button></p>';
    }
    if (view === "ask") {
      return head() + "<h2>Find my card</h2><p class=\"sub\">Enter the email you joined with. We'll send you a 6-digit code.</p>" + errLine() +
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
        '<p class="alt">Already a member? <button class="lk" data-a="ask">Find my card</button></p>';
    }
    return head() + "<h2>" + esc(cfg.heading) + '</h2><p class="sub">' + esc(cfg.subheading) + "</p>" + cardHtml(0, "You") + errLine() +
      '<form data-f="join"><div class="f"><label for="n">Name</label><input id="n" name="name" autocomplete="name" required maxlength="80" value="' + esc(name) + '"></div>' +
      '<div class="f"><label for="e">Email</label><input id="e" name="email" type="email" autocomplete="email" required maxlength="200" value="' + esc(email) + '"></div>' +
      (cfg.showPhone ? '<div class="f"><label for="p">Phone <span class="opt">· optional</span></label><input id="p" name="phone" type="tel" autocomplete="tel" maxlength="40"></div>' : "") +
      (cfg.showBirthday ? '<div class="f"><label for="b">Birthday <span class="opt">· optional</span></label><input id="b" name="birthday" type="date"></div>' : "") +
      '<input class="hp" name="hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">" + esc(busy ? "One moment…" : cfg.buttonLabel) + "</button></form>" +
      '<p class="alt">Already a member? <button class="lk" data-a="ask">Find my card</button></p>';
  };

  var panel = function () {
    return '<div class="panel" role="' + (MODE === "button" ? "dialog" : "region") + '" aria-label="' + esc(cfg.businessName) + ' loyalty card">' +
      (MODE === "button" ? '<button class="x" data-a="close" aria-label="Close">×</button>' : "") +
      '<div aria-live="polite">' + body() + "</div>" + powered() + "</div>";
  };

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
    if (confetti) { var n = confetti; confetti = 0; burst(n); }
  };

  // ─── Confetti (top of the panel only, never over the text; off with reduced motion) ──
  var burst = function (count) {
    if (reduced()) return;
    hosts.forEach(function (root) {
      var p = root.querySelector(".panel");
      if (!p) return;
      var cv = document.createElement("canvas");
      cv.className = "cf";
      p.appendChild(cv);
      var w = (cv.width = p.clientWidth * 2);
      var h = (cv.height = Math.max(200, p.clientHeight * 0.4) * 2);
      var ctx = cv.getContext("2d");
      if (!ctx) return;
      var colors = [cfg.card.color, cfg.accent, CORAL, "#F6C9B5", "#A9D8BF"];
      var bits = [];
      for (var i = 0; i < count; i++) {
        bits.push({ x: w * (0.15 + Math.random() * 0.7), y: h * Math.random() * 0.3, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 7 - 2, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, s: 8 + Math.random() * 10, c: colors[i % colors.length] });
      }
      var start = performance.now();
      var tick = function (t) {
        var k = (t - start) / 1500;
        ctx.clearRect(0, 0, w, h);
        bits.forEach(function (b) {
          b.vy += 0.35; b.x += b.vx; b.y += b.vy; b.r += b.vr;
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - k);
          ctx.translate(b.x, b.y); ctx.rotate(b.r);
          ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
          ctx.restore();
        });
        if (k < 1) requestAnimationFrame(tick); else cv.remove();
      };
      requestAnimationFrame(tick);
    });
  };

  var go = function (next, err) { view = next; error = err || ""; busy = false; render(); };

  // ─── Wallet: tap → iPhone sheet → poll our server for Apple's registration ──
  var stopPoll = function () { if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; } };
  var addToWallet = function () {
    if (!member) return;
    stopPoll();
    go("adding");
    if (PREVIEW) { pollTimer = setTimeout(function () { confetti = 30; go("added"); }, 1500); return; }
    location.href = member.passUrl;
    var until = Date.now() + WAIT_MS;
    var poll = function () {
      req("GET", "/wallet-status?t=" + encodeURIComponent(member.token)).then(function (r) {
        if (r.walletStatus === "added") { stopPoll(); confetti = 30; return go("added"); }
        if (Date.now() > until) { stopPoll(); return go("nosignal"); }
        pollTimer = setTimeout(poll, POLL_MS);
      }).catch(function () {
        if (Date.now() > until) { stopPoll(); go("nosignal"); } else pollTimer = setTimeout(poll, POLL_MS);
      });
    };
    pollTimer = setTimeout(poll, POLL_MS);
  };

  var joined = function (r) {
    member = { cardUrl: r.cardUrl, passUrl: r.passUrl, token: r.token };
    if (r.name) name = r.name;
    if (r.walletStatus === "added") return go("added");
    confetti = 80;
    go("signed");
  };

  var askCode = function () {
    if (PREVIEW) return go("code");
    busy = true; error = ""; render();
    req("POST", "/code", { email: email }).then(function (r) { go(r.__status === 200 ? "code" : "ask", r.error); }).catch(function () { go("ask", "No connection. Try again."); });
  };

  var submit = function (kind, form) {
    var data = {};
    new FormData(form).forEach(function (v, k) { data[k] = String(v); });
    if (data.email) email = data.email.trim();
    if (data.name) name = data.name.trim();
    if (kind === "ask") return askCode();
    if (PREVIEW) { if (kind === "join") joined({ cardUrl: "#", passUrl: "#", token: "", name: name }); return; }
    busy = true; error = ""; render();
    if (kind === "join") {
      data.pageUrl = location.href;
      req("POST", "/join", data).then(function (r) {
        if (r.status === "joined") return joined(r);
        if (r.status === "exists") return go("exists");
        if (r.status === "full") { cfg.full = true; return go("form"); }
        if (r.status === "off") { cfg.enabled = false; return go("form"); }
        go("form", r.error || "Something went wrong. Try again.");
      }).catch(function () { go("form", "No connection. Try again."); });
    } else if (kind === "code") {
      req("POST", "/verify", { email: email, code: (data.code || "").trim() }).then(function (r) {
        if (r.cardUrl) return joined(r);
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
      else if (a === "close" || a === "ov") { open = false; stopPoll(); if (view !== "form" && view !== "ask" && view !== "code") view = "form"; render(); }
      else if (a === "back") go("form");
      else if (a === "ask") go("ask");
      else if (a === "send" && !busy) askCode();
      else if (a === "wallet") addToWallet();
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
