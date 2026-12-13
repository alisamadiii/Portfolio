/*!
 * Loyalty card sign-up form. Renders the form the client designed in Client
 * Hub (Loyalty → Design) into every <div data-ah-loyalty> on the page.
 *
 *   <div data-ah-loyalty></div>
 *   <script src="https://api.alisamadii.com/loyalty-widget.js" data-key="PROJECT_ID" defer></script>
 *
 * Apple style (client-hub-design/loyalty-handoff LOYALTY-SPEC §5): grouped
 * rows like iOS Settings, a Wallet-looking pass, sheets that slide up, light
 * and dark tokens. data-mode: "inline" (a card in the page), "button" (their
 * button opens the form as a sheet), "page" (the hub's hosted sign-up page:
 * glass nav + Find my card). Shadow DOM. The stamp color drives the button
 * and filled stamps; text on any color is ink or white, whichever contrasts
 * more.
 *
 * After joining: confetti, "You're in", Add to Apple Wallet. The browser gets
 * no event when someone taps Add in the iPhone's sheet, so the form polls
 * /wallet-status (Apple's device registration flips it) for 20 s: Added, or a
 * "Didn't see it?" fallback. Find my card emails a 6-digit code.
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
  // The owner app's Join QR adds ?s=<uuid> to the hosted page: sent with the
  // sign-up so that phone sees this customer finish.
  var SESSION = MODE === "page" ? (/[?&]s=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:&|$)/i.exec(location.search) || [])[1] : null;
  var API = (script.getAttribute("data-api") || new URL(script.src).origin).replace(/\/$/, "");
  if (!KEY && !PREVIEW) return;
  if (window.__ahLoyaltyMounted) return;
  window.__ahLoyaltyMounted = true;

  var INK = "#1C1C1E";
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
  // Ink or white on a color, whichever has more contrast (same rule as lib/loyalty/shared.ts).
  var onAccent = function (hex) {
    var l = lum(hex);
    return (l + 0.05) / (lum(INK) + 0.05) >= 1.05 / (l + 0.05) ? INK : "#FFFFFF";
  };
  // Stamps per row (same as stampsPerRow): 4 up to 8, 5 for 10, 6 for 12.
  // The reward mid-sentence and the progress line (same rules as lib/loyalty/shared.ts).
  var inSentence = function (reward) {
    var r = String(reward || "").trim() || "a reward";
    return /^[A-Z](?:[a-z]|\s)/.test(r) ? r.charAt(0).toLowerCase() + r.slice(1) : r;
  };
  var leftText = function (stamps, n, reward) {
    return n - stamps > 0 ? n - stamps + " more for " + inSentence(reward) : "Reward ready: " + inSentence(reward);
  };
  // The card color mixed 25% toward white: the far end of the Bold gradient.
  var tint = function (hex) {
    var v = String(hex).replace("#", "");
    if (v.length === 3) v = v.replace(/./g, "$&$&");
    var n = parseInt(v, 16);
    return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (c) { return ("0" + Math.round(c + (255 - c) * 0.25).toString(16)).slice(-2); }).join("");
  };
  var GIFT = '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M3 7h18v3H3zM12 7v13M12 7c-1.2-3-5-3.2-5-1 0 1.2 2.5 1 5 1zm0 0c1.2-3 5-3.2 5-1 0 1.2-2.5 1-5 1z"/></g>';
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
  var CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var G =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  // iOS tokens (LOYALTY-SPEC §5): light, and dark for theme "dark" / "auto" at night.
  var LIGHT = "--bg:#F2F2F7;--cell:#FFFFFF;--tx:#000000;--mu:#6C6C70;--te:#AEAEB2;--sep:rgba(60,60,67,.18);--fill:#E5E5EA;--link:#007AFF;--ok:#34C759;--glass:rgba(242,242,247,.82);--err:#FF3B30;--tile:#1C1C1E;--dim:rgba(0,0,0,.4);--edge:transparent;color-scheme:light";
  var DARK = "--bg:#000000;--cell:#1C1C1E;--tx:#FFFFFF;--mu:#98989F;--te:#636366;--sep:rgba(84,84,88,.65);--fill:#2C2C2E;--link:#0A84FF;--ok:#30D158;--glass:rgba(22,22,24,.82);--err:#FF453A;--tile:#3A3A3C;--dim:rgba(0,0,0,.6);--edge:rgba(255,255,255,.14);color-scheme:dark";
  // A sheet sits one level up in dark (iOS elevated background), so it stands off the black page.
  var RAISED = "--bg:#1C1C1E;--cell:#2C2C2E;--fill:#3A3A3C";
  var EASE = "cubic-bezier(.32,.72,0,1)";

  var CSS =
    ":host{all:initial;display:block}" +
    "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,system-ui,sans-serif}" +
    ".w{" + LIGHT + ";color:var(--tx);font-size:17px;line-height:1.35;-webkit-font-smoothing:antialiased;letter-spacing:-.01em}" +
    ".w.dk{" + DARK + "}" +
    ".w.dk .sheet{" + RAISED + "}" +
    "@media (prefers-color-scheme:dark){.w.au{" + DARK + "}.w.au .sheet{" + RAISED + "}}" +
    "p{margin:0}h2{margin:0}" +
    // Layouts
    ".page{background:var(--bg);min-height:100dvh;position:relative;overflow:hidden}" +
    ".nav{position:sticky;top:0;z-index:5;height:50px;display:flex;align-items:center;gap:10px;padding:0 16px;background:var(--glass);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);border-bottom:.5px solid var(--sep)}" +
    ".nav .bn{font-size:16px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".body{max-width:440px;margin:0 auto;padding:20px 16px 32px;position:relative}" +
    ".inl{background:var(--cell);border-radius:16px;padding:18px;max-width:440px;margin:0 auto;box-shadow:0 1px 2px rgba(0,0,0,.06),0 8px 24px rgba(0,0,0,.06),inset 0 0 0 .5px var(--edge);position:relative;overflow:hidden}" +
    ".inl .grp{background:var(--bg)}" +
    ".ih{display:flex;align-items:center;gap:10px;margin-bottom:14px}.ih b{display:block;font-size:17px;font-weight:600}.ih small{display:block;font-size:13px;color:var(--mu)}" +
    // Type
    ".t1{font-size:28px;line-height:1.15;font-weight:700;letter-spacing:-.02em;margin:0 0 6px}" +
    ".t0{font-size:34px;line-height:1.1;font-weight:700;letter-spacing:-.02em;margin:0 0 8px}" +
    ".sub{color:var(--mu);font-size:17px;margin-bottom:18px}" +
    ".c{text-align:center}" +
    // Logo tile
    ".tile{width:28px;height:28px;border-radius:7px;flex:none;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:8px;background:var(--tile);color:#fff;overflow:hidden}" +
    ".tile img{width:100%;height:100%;object-fit:cover;display:block}" +
    // Pass
    ".pass{position:relative;border-radius:16px;padding:16px 18px 18px;margin-bottom:22px;box-shadow:0 10px 28px rgba(0,0,0,.16),inset 0 0 0 .5px var(--edge)}" +
    ".ph{display:flex;align-items:flex-start;gap:10px}.ph .pn{flex:1;font-size:16px;font-weight:600;padding-top:4px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".lb{display:block;font-size:10px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;opacity:.78}" +
    ".ps{text-align:right;line-height:1.1}.ps b{font-size:20px;font-weight:600}" +
    ".grid{display:grid;gap:9px;margin:16px 0 18px;width:max-content}" +
    ".st{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center}.st svg{width:18px;height:18px}" +
    ".st.e{border:1.5px dashed color-mix(in srgb,currentColor 50%,transparent)}.st.e svg{width:16px;height:16px;opacity:.8}" +
    // Card styles: photo band, Bold band, poster
    ".band{position:relative;margin:16px -18px 18px;padding:16px 18px;overflow:hidden}.band .grid{position:relative;margin:0}" +
    ".band img,.pass.po>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}" +
    ".band .cshd{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.62),rgba(0,0,0,.15))}" +
    ".bd{display:flex;flex-direction:column;gap:10px}.bd .ctop{display:flex;justify-content:space-between;align-items:flex-start}.bd .bn{font-size:46px;font-weight:700;line-height:1;letter-spacing:-.02em}" +
    ".bd .gc{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none}.bd .gc svg{width:18px;height:18px}" +
    ".bd .bar{height:8px;border-radius:99px;overflow:hidden}.bd .bar i{display:block;height:100%;border-radius:99px}.bd .bl{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".pass.po{overflow:hidden;display:flex;flex-direction:column;aspect-ratio:1035/1515}.pass.po>.cshd{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.5),rgba(0,0,0,0) 30%,rgba(0,0,0,0) 55%,rgba(0,0,0,.72))}" +
    ".pass.po .ph,.pass.po .pf,.pass.po .pl{position:relative}.pass.po .pf{margin-top:auto}.pass.po .pl{font-size:13px;opacity:.9;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".pf{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}.pf b{display:block;font-size:15px;font-weight:600;margin-top:2px}.pf .r{text-align:right}" +
    ".added{position:absolute;top:-11px;left:50%;transform:translateX(-50%);background:var(--ok);color:#fff;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600;white-space:nowrap}" +
    ".strip{display:flex;align-items:center;gap:10px;border-radius:12px;padding:10px 12px;margin-bottom:14px;box-shadow:inset 0 0 0 .5px var(--edge)}.strip .dots{display:flex;gap:5px;flex:1;flex-wrap:wrap}.strip .dots i{width:14px;height:14px;border-radius:50%;border:1.3px dashed currentColor;opacity:.55}.strip b{font-size:15px}" +
    // Grouped rows
    ".gh{font-size:13px;color:var(--mu);margin:0 16px 6px}" +
    ".gf{font-size:13px;color:var(--mu);margin:6px 16px 0}" +
    ".grp{background:var(--cell);border-radius:12px;overflow:hidden;margin-bottom:22px}" +
    ".grp.tight{margin-bottom:0}" +
    ".row{position:relative;display:flex;align-items:center;gap:12px;min-height:44px;padding:0 16px;font-size:17px;color:var(--tx);text-decoration:none;background:none;border:0;width:100%;text-align:left;cursor:pointer}" +
    ".row+.row:before{content:'';position:absolute;top:0;right:0;left:16px;height:.5px;background:var(--sep)}" +
    ".row .lab{width:88px;flex:none}" +
    ".row input{flex:1;min-width:0;height:44px;border:0;background:transparent;color:var(--tx);font-size:17px;outline:none;padding:0}" +
    ".row input::placeholder{color:var(--te)}" +
    ".row .ic{width:28px;height:28px;border-radius:7px;flex:none;display:flex;align-items:center;justify-content:center;background:#fff;box-shadow:inset 0 0 0 .5px var(--sep)}.row .ic svg{width:18px;height:18px}" +
    ".row .ic.blk{background:#000;color:#fff}" +
    ".row .tx{flex:1;padding:11px 0}.chev{width:16px;height:16px;color:var(--te);flex:none}" +
    // Buttons
    ".btn{width:100%;height:50px;border:0;border-radius:14px;background:var(--ac);color:var(--on);font-size:17px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none}" +
    ".btn[disabled]{opacity:.55;cursor:default}" +
    ".lk{background:none;border:0;padding:0;color:var(--link);font-size:17px;cursor:pointer;text-decoration:none}" +
    ".nav .lk{font-size:16px}" +
    ".alt{margin-top:16px;text-align:center}" +
    ".badge{width:100%;height:54px;border:0;border-radius:12px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;gap:12px;box-shadow:inset 0 0 0 1px #A6A6A6;cursor:pointer}" +
    ".badge[disabled]{opacity:.7;cursor:default}" +
    ".bw{width:30px;height:24px;border-radius:5px;background:#2B2B2B;position:relative;overflow:hidden;flex:none}" +
    ".bw i{position:absolute;left:3px;right:3px;height:4px;border-radius:2px}" +
    ".bw i:nth-child(1){top:3px;background:#3FA9F5}.bw i:nth-child(2){top:7px;background:#F5B83F}.bw i:nth-child(3){top:11px;background:#F25C54}.bw i:nth-child(4){left:0;right:0;bottom:0;top:auto;height:10px;background:#1A1A1A;border-radius:0 0 5px 5px}" +
    ".bt{display:flex;flex-direction:column;line-height:1.05;text-align:left}.bt small{font-size:11px}.bt b{font-size:20px;font-weight:600;letter-spacing:-.01em}" +
    // Info cell, success
    ".info{display:flex;gap:12px;background:var(--cell);border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:15px}" +
    ".info .ii{width:28px;height:28px;border-radius:7px;flex:none;display:flex;align-items:center;justify-content:center;background:#FF9F0A;color:#fff;font-weight:700}" +
    ".info b{display:block;font-size:17px;font-weight:600;margin-bottom:2px}.info span{color:var(--mu)}" +
    ".ok{width:76px;height:76px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:8px auto 16px;background:var(--ok);color:#fff}" +
    ".ok svg{width:38px;height:38px}" +
    ".err{color:var(--err);font-size:15px;margin:0 16px 12px}" +
    ".pw{margin-top:18px;text-align:center;font-size:12px;color:var(--te)}.pw a{color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:2px}" +
    ".hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}" +
    // Launcher + sheets
    ".launch{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 18px;border:0;border-radius:12px;font-size:16px;font-weight:600;cursor:pointer}" +
    ".ov{position:fixed;inset:0;background:var(--dim);z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;animation:fade .3s ease both}" +
    ".sheet{width:100%;max-width:520px;max-height:calc(100dvh - 40px);overflow:auto;background:var(--bg);color:var(--tx);border-radius:20px 20px 0 0;box-shadow:inset 0 .5px 0 var(--edge);padding:8px 16px 28px;position:relative;animation:up .52s " + EASE + " both}" +
    ".grab{width:36px;height:5px;border-radius:3px;background:var(--te);opacity:.6;margin:0 auto 6px}" +
    ".sh{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:44px;margin-bottom:8px}.sh b{font-size:17px;font-weight:600;text-align:center}.sh .lk{justify-self:start}" +
    ".pop{animation:pop .52s " + EASE + " both}" +
    "@keyframes up{from{transform:translateY(100%)}to{transform:none}}" +
    "@keyframes fade{from{opacity:0}to{opacity:1}}" +
    "@keyframes pop{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.15);opacity:1}100%{transform:scale(1)}}" +
    ".added.pop{animation-name:popc}@keyframes popc{0%{transform:translateX(-50%) scale(.3);opacity:0}60%{transform:translateX(-50%) scale(1.15);opacity:1}100%{transform:translateX(-50%) scale(1)}}" +
    "@media (prefers-reduced-motion:reduce){.sheet,.ov,.pop{animation:none!important}}" +
    "canvas.cf{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1}";

  // ─── State ────────────────────────────────────────────────────
  var cfg = null;
  // Main: form | exists | signed | adding | added | nosignal
  var view = "form";
  // Find my card sheet: null | ask | code
  var find = null;
  var email = "";
  var name = "";
  var error = "";
  var busy = false;
  var member = null; // { cardUrl, passUrl, token, stamps }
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

  // ─── Pieces ───────────────────────────────────────────────────
  var tile = function () {
    if (cfg.logoUrl) return '<span class="tile"><img src="' + esc(cfg.logoUrl) + '" alt=""></span>';
    var letters = String(cfg.card.name || cfg.businessName || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "•";
    return '<span class="tile">' + esc(letters) + "</span>";
  };

  var stampDot = function (filled, gift) {
    return filled
      ? '<span class="st" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '"><svg viewBox="0 0 24 24">' + (ICONS[cfg.card.stampIcon] || ICONS.check) + "</svg></span>"
      : '<span class="st e">' + (gift ? '<svg viewBox="0 0 24 24">' + GIFT + "</svg>" : "") + "</span>";
  };

  // The band under the pass header in the card's style: stamps, stamps on the cover photo, or the Bold number and bar.
  var band = function (stamps) {
    var c = cfg.card;
    var n = c.stampsRequired;
    if (c.style === "bold") {
      var fg = onAccent(c.color);
      var full = stamps >= n;
      return '<div class="band bd" style="background:linear-gradient(135deg,' + esc(c.color) + "," + tint(c.color) + ')">' +
        '<div class="ctop"><b class="bn">' + stamps + " / " + n + '</b><span class="gc" style="' + (full ? "background:" + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) : "background:color-mix(in srgb," + fg + " 14%,transparent)") + '"><svg viewBox="0 0 24 24">' + GIFT + "</svg></span></div>" +
        '<div class="bar" style="background:color-mix(in srgb,' + fg + ' 20%,transparent)"><i style="width:' + (stamps / n) * 100 + "%;background:" + esc(cfg.accent) + '"></i></div>' +
        '<span class="bl">' + esc(leftText(stamps, n, c.rewardText)) + "</span></div>";
    }
    var out = "";
    for (var i = 0; i < n; i++) out += stampDot(i < stamps, i === n - 1);
    var grid = '<div class="grid" style="grid-template-columns:repeat(' + perRow(n) + ',32px)">' + out + "</div>";
    if (c.style !== "photo") return grid;
    return '<div class="band">' + (c.coverUrl ? '<img src="' + esc(c.coverUrl) + '" alt=""><span class="cshd"></span>' : "") + grid + "</div>";
  };

  var pass = function (stamps, memberName, addedTag) {
    var c = cfg.card;
    var n = c.stampsRequired;
    var shown = Math.min(stamps, n);
    // Photo and Poster cards are always dark; the others use the card color.
    var dark = c.style === "photo" || c.style === "poster";
    var bg = dark ? "#141414" : c.color;
    var tag = addedTag ? '<span class="added pop">✓ Added</span>' : "";
    var head = '<div class="ph">' + tile() + '<span class="pn">' + esc(c.name) + '</span><span class="ps"><span class="lb">Stamps</span><b>' + shown + (c.style === "poster" ? " / " : "/") + n + "</b></span></div>";
    var reward = '<span class="lb">Reward</span><b>' + esc(c.rewardText) + "</b>";
    var member = '<span class="lb">Member</span><b>' + esc(memberName) + "</b>";
    if (c.style === "poster") {
      // Poster: the artwork fills the card, no stamp circles.
      return '<div class="pass po" style="background:' + bg + ';color:#fff">' + (c.posterUrl ? '<img src="' + esc(c.posterUrl) + '" alt="">' : "") + '<span class="cshd"></span>' + tag + head +
        '<div class="pf"><span>' + member + '</span><span class="r">' + reward + "</span></div>" +
        '<span class="pl">' + esc(leftText(stamps, n, c.rewardText)) + "</span></div>";
    }
    return '<div class="pass" style="background:' + esc(bg) + ";color:" + (dark ? "#fff" : onAccent(c.color)) + '">' + tag + head + band(shown) +
      '<div class="pf"><span>' + reward + '</span><span class="r">' + member + "</span></div></div>";
  };

  // The website card's one-line pass (screen 08 #2).
  var strip = function () {
    var c = cfg.card;
    var dots = "";
    for (var i = 0; i < c.stampsRequired; i++) dots += "<i></i>";
    return '<div class="strip" style="background:' + esc(c.color) + ";color:" + onAccent(c.color) + '">' + tile() + '<span class="dots">' + dots + "</span><b>0/" + c.stampsRequired + "</b></div>";
  };

  var errLine = function () { return error ? '<p class="err" role="alert">' + esc(error) + "</p>" : ""; };
  // Always on: every customer sees who built it (Ali, 2026-12-08).
  var powered = function () { return '<p class="pw">Powered by <a href="https://www.alisamadii.com" target="_blank" rel="noopener">Ali Samadi Agency</a></p>'; };
  var who = function () { return firstName(name) || "You"; };

  var badge = function () {
    var adding = view === "adding";
    return '<button class="badge" data-a="wallet"' + (adding ? " disabled" : "") + ' aria-label="Add to Apple Wallet"><span class="bw" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
      '<span class="bt">' + (adding ? "<b>Adding to Wallet…</b>" : "<small>Add to</small><b>Apple Wallet</b>") + "</span></button>";
  };

  var link = function (href, label) { return '<a class="lk" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(label) + "</a>"; };

  var fields = function () {
    return '<div class="grp tight">' +
      '<label class="row"><span class="lab">Name</span><input name="name" autocomplete="name" required maxlength="80" placeholder="Your name" value="' + esc(name) + '"></label>' +
      '<label class="row"><span class="lab">Email</span><input name="email" type="email" autocomplete="email" required maxlength="200" placeholder="you@email.com" value="' + esc(email) + '"></label>' +
      (cfg.showPhone ? '<label class="row"><span class="lab">Phone</span><input name="phone" type="tel" autocomplete="tel" maxlength="40" placeholder="Optional"></label>' : "") +
      (cfg.showBirthday ? '<label class="row"><span class="lab">Birthday</span><input name="birthday" type="date"></label>' : "") +
      "</div>";
  };

  var joinForm = function (withFooter) {
    return '<form data-f="join">' + (MODE === "page" ? '<p class="gh">Your details</p>' : "") + fields() +
      (withFooter ? '<p class="gf">We\'ll email your card so you can get it back on a new phone.</p>' : "") +
      '<div style="height:18px"></div>' + errLine() +
      '<input class="hp" name="hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">" + esc(busy ? "One moment…" : cfg.buttonLabel) + "</button></form>";
  };

  var infoCell = function (title, text) {
    return '<div class="info"><span class="ii" aria-hidden="true">i</span><span><b>' + esc(title) + "</b><span>" + text + "</span></span></div>";
  };

  // ─── Views ────────────────────────────────────────────────────
  var mainView = function () {
    if (!cfg.enabled) {
      return '<h2 class="t1">' + esc(cfg.heading) + "</h2><div style=\"height:12px\"></div>" + infoCell("Not taking new members right now", "Ask the team at " + esc(cfg.businessName) + " about the loyalty card.");
    }
    var cardHref = member ? member.cardUrl : "#";
    if (view === "signed" || view === "adding") {
      var wallet = canWallet();
      return '<h2 class="t0">You\'re in, ' + esc(who()) + "!</h2>" +
        '<p class="sub">' + (wallet ? "Your card is ready. Add it to Apple Wallet so it's always one tap away." : "Your card is ready. Open it and add the page to your home screen.") + "</p>" +
        pass(member ? member.stamps : 0, name || "You") +
        (wallet
          ? badge() + '<p class="alt">' + link(cardHref, "Open my card instead") + "</p>"
          : '<a class="btn" href="' + esc(cardHref) + '" target="_blank" rel="noopener">Open my card</a><p class="gf" style="text-align:center;margin-top:10px">Tip: Share → Add to Home Screen. Show it at the counter on every visit.</p>');
    }
    if (view === "added") {
      return '<div class="c"><span class="ok pop"><svg viewBox="0 0 24 24">' + ICONS.check + '</svg></span><h2 class="t1">In your Wallet</h2><p class="sub">Show it at the counter on your next visit. Stamps show up on the card by themselves.</p></div>' +
        pass(member ? member.stamps : 0, name || "You", true) +
        '<div class="grp">' +
        (cfg.reviewUrl ? '<a class="row" href="' + esc(cfg.reviewUrl) + '" target="_blank" rel="noopener"><span class="ic">' + G + '</span><span class="tx">Leave us a Google review</span>' + CHEV + "</a>" : "") +
        '<a class="row" href="' + esc(member ? member.passUrl : "#") + '"><span class="ic blk"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16"/></g></svg></span><span class="tx">Open in Wallet</span>' + CHEV + "</a></div>";
    }
    if (view === "nosignal") {
      return '<h2 class="t0">You\'re in, ' + esc(who()) + "!</h2>" + pass(member ? member.stamps : 0, name || "You") +
        infoCell("Didn't see it in Wallet?", "Tap the button again, or open your card here. It works the same at the counter.") +
        badge() + '<p class="alt">' + link(cardHref, "Open my card") + "</p>";
    }
    if (view === "exists") {
      return '<h2 class="t1">You already have a card</h2><p class="sub">We\'ll email a 6-digit code to ' + esc(email) + " to open it.</p>" + errLine() +
        '<button class="btn" data-a="send"' + (busy ? " disabled" : "") + ">Email me a code</button>" +
        '<p class="alt"><button class="lk" data-a="back">Use another email</button></p>';
    }
    if (cfg.full) {
      return '<h2 class="t1">' + esc(cfg.heading) + "</h2><div style=\"height:12px\"></div>" + infoCell("New sign-ups are closed right now", "Ask staff at " + esc(cfg.businessName) + ".") +
        '<p class="alt"><button class="lk" data-a="find">Already a member? Find my card</button></p>';
    }
    // The form
    if (MODE === "inline") {
      return '<div class="ih">' + tile() + "<span><b>Join our rewards</b><small>" + cfg.card.stampsRequired + " stamps = " + esc(cfg.card.rewardText) + "</small></span></div>" +
        strip() + joinForm(false) + '<p class="alt"><button class="lk" data-a="find" style="font-size:15px">Already a member? Find my card</button></p>';
    }
    return (MODE === "page" ? '<h2 class="t1">' + esc(cfg.heading) + '</h2><p class="sub">' + esc(cfg.subheading) + "</p>" : "") +
      pass(0, "You") + joinForm(MODE === "page") +
      (MODE === "button" ? '<p class="alt"><button class="lk" data-a="find" style="font-size:15px">Already a member? Find my card</button></p>' : "");
  };

  var findView = function () {
    var head = '<div class="sh"><button class="lk" data-a="cancel">Cancel</button><b>Find my card</b><span></span></div>';
    if (find === "code") {
      return head + '<p class="sub c" style="font-size:15px">If ' + esc(email) + " has a card, a 6-digit code is on its way. It's valid for 10 minutes.</p>" +
        '<form data-f="code"><div class="grp tight"><label class="row"><span class="lab">Code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="123456"></label></div><div style="height:18px"></div>' + errLine() +
        '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">Open my card</button></form>" +
        '<p class="alt"><button class="lk" data-a="resend" style="font-size:15px">Send a new code</button></p>';
    }
    return head + '<p class="sub c" style="font-size:15px">We\'ll email you a 6-digit code. Enter it here and your card opens, ready to add to Apple Wallet again.</p>' +
      '<form data-f="ask"><div class="grp tight"><label class="row"><span class="lab">Email</span><input name="email" type="email" autocomplete="email" required placeholder="you@email.com" value="' + esc(email) + '"></label></div><div style="height:18px"></div>' + errLine() +
      '<button class="btn" type="submit"' + (busy ? " disabled" : "") + ">Email me a code</button></form>";
  };

  var sheet = function (content) {
    return '<div class="ov" data-a="ov"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + content + "</div></div>";
  };

  var render = function () {
    if (!cfg) return;
    hosts.forEach(function (root) {
      var inner;
      if (MODE === "button") {
        var joinSheet = '<div class="sh"><button class="lk" data-a="close">Cancel</button><b>Join our rewards</b><span></span></div><div data-cf style="position:relative" aria-live="polite">' + mainView() + powered() + "</div>";
        inner = '<button class="launch" data-a="open" style="background:' + esc(cfg.accent) + ";color:" + onAccent(cfg.accent) + '">' + esc(cfg.buttonLabel) + "</button>" +
          (find ? sheet(findView()) : open ? sheet(joinSheet) : "");
      } else if (MODE === "page") {
        var showFind = view === "form" && cfg.enabled;
        inner = '<div class="page" data-cf><div class="nav">' + tile() + '<span class="bn">' + esc(cfg.businessName) + "</span>" + (showFind ? '<button class="lk" data-a="find">Find my card</button>' : "") + "</div>" +
          '<div class="body" aria-live="polite">' + mainView() + powered() + "</div></div>" + (find ? sheet(findView()) : "");
      } else {
        inner = '<div class="inl" data-cf aria-live="polite">' + mainView() + powered() + "</div>" + (find ? sheet(findView()) : "");
      }
      root.innerHTML = "<style>" + CSS + '</style><div class="w' + themeClass() + '" style="' + vars() + '">' + inner + "</div>";
    });
    if (confetti) { var n = confetti; confetti = 0; burst(n); }
  };

  // ─── Confetti: falls once (~1.6 s) and fades out; off with reduced motion ──
  var burst = function (count) {
    if (reduced()) return;
    hosts.forEach(function (root) {
      var p = root.querySelector("[data-cf]");
      if (!p) return;
      var cv = document.createElement("canvas");
      cv.className = "cf";
      p.appendChild(cv);
      var w = (cv.width = p.clientWidth * 2);
      var h = (cv.height = p.clientHeight * 2);
      var ctx = cv.getContext("2d");
      if (!ctx) return;
      var colors = [cfg.card.color, cfg.accent, CORAL, "#F6C9B5", "#A9D8BF"];
      // Canvas y of the content's bottom edge (the last button / link / group).
      var all = p.querySelectorAll(".alt, .grp, .badge, .pw");
      var last = all[all.length - 1];
      var pr = p.getBoundingClientRect();
      var top = Math.min(h * 0.85, Math.max(h * 0.45, last ? (last.getBoundingClientRect().bottom - pr.top) * 2 + 24 : h * 0.6));
      var bits = [];
      for (var i = 0; i < count; i++) {
        // Burst up from below the content, then fall into the empty space (never over the text).
        bits.push({ x: w * (0.1 + Math.random() * 0.8), y: top + 30 + Math.random() * 40, vx: (Math.random() - 0.5) * 7, vy: -1 - Math.random() * 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.25, s: 10 + Math.random() * 12, c: colors[i % colors.length] });
      }
      var start = performance.now();
      var tick = function (t) {
        var k = (t - start) / 1600;
        ctx.clearRect(0, 0, w, h);
        bits.forEach(function (b) {
          b.vy += 0.45; b.x += b.vx; b.y += b.vy; b.r += b.vr;
          ctx.save();
          ctx.globalAlpha = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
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
  var goFind = function (next, err) { find = next; error = err || ""; busy = false; render(); };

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
        if (typeof r.stamps === "number") member.stamps = r.stamps;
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
    member = { cardUrl: r.cardUrl, passUrl: r.passUrl, token: r.token, stamps: r.stamps || 0 };
    if (r.name) name = r.name;
    find = null;
    if (MODE === "button") open = true;
    if (r.walletStatus === "added") return go("added");
    confetti = 80;
    go("signed");
  };

  var askCode = function () {
    if (PREVIEW) return goFind("code");
    busy = true; error = ""; render();
    req("POST", "/code", { email: email }).then(function (r) { goFind(r.__status === 200 ? "code" : "ask", r.error); }).catch(function () { goFind("ask", "No connection. Try again."); });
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
      if (SESSION) data.session = SESSION.toLowerCase();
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
        goFind("code", r.error || "That code didn't work.");
      }).catch(function () { goFind("code", "No connection. Try again."); });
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
      else if (a === "ov" || a === "cancel" || a === "close") {
        if (find) { find = null; error = ""; render(); return; }
        open = false; stopPoll();
        if (view === "exists") view = "form";
        render();
      }
      else if (a === "back") go("form");
      else if (a === "find") goFind("ask");
      else if (a === "send" && !busy) { find = "ask"; askCode(); }
      else if (a === "resend" && !busy) askCode();
      else if (a === "wallet") addToWallet();
    });
    root.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (find) { find = null; render(); } else if (open) { open = false; render(); }
    });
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
