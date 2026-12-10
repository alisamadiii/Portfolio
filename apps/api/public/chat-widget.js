/*
 * Ali Samadii LLC AI chat widget.
 * <script src="https://api.alisamadii.com/chat-widget.js" data-key="PROJECT_ID" async></script>
 * data-key is the project id, the same value the forms snippet (leads.js) uses.
 * Optional attributes: data-pages="/services/*,/contact" (show only there),
 * data-hide="/checkout,/cart", data-open="true" (open on load).
 * Renders inside a Shadow DOM so the page's CSS can't leak in or out. Replies,
 * buttons and cards come from the server as typed "parts"; nothing here
 * renders server HTML. Public API: window.AgencyChat (open, close, identify,
 * on, setConfig). Visual source of truth: client-hub-design/ai-chat-handoff/.
 */
(function () {
  var script = document.currentScript;
  if (!script || window.__agencyChatMounted) return;
  var key = script.getAttribute("data-key");
  var token = script.getAttribute("data-token");
  var preview = script.getAttribute("data-preview") === "1";
  if (!key && !token && !preview) return;
  window.__agencyChatMounted = true;

  var API = (script.getAttribute("data-api") || new URL(script.src).origin).replace(/\/$/, "");
  var PAGES = script.getAttribute("data-pages") || "";
  var HIDE = script.getAttribute("data-hide") || "";
  var OPEN_ON_LOAD = script.getAttribute("data-open") === "true";
  var KEY = key || "sandbox";

  var config = {
    enabled: true, name: "Assistant", initial: "A", logoUrl: null, status: "Usually replies instantly",
    accent: "#2563EB", theme: "auto", position: "right", launcherStyle: "round", launcherLabel: "",
    welcome: "Hi! How can I help?", suggestions: [], bookingUrl: null,
    behavior: { autoOpenAfterSec: null, askContactFirst: false, sound: true },
  };

  /* ---------- storage (never throws) ---------- */
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
    sget: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    sset: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
  };
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, "");
    var s = ""; for (var i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16); return s;
  }
  var visitorId = store.get("agencychat:vid");
  if (!visitorId || !/^[A-Za-z0-9_-]{8,64}$/.test(visitorId)) { visitorId = uuid(); store.set("agencychat:vid", visitorId); }
  if (token) visitorId = "t" + uuid().slice(0, 20); // every test session is a fresh visitor

  /* ---------- color helpers ---------- */
  function hex(h) { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join(""); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) || 0; }); }
  function lum(h) { var c = hex(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function rgba(h, a) { return "rgba(" + hex(h).join(",") + "," + a + ")"; }
  function themeVars() {
    var dark = config.theme === "dark" || (config.theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var L = lum(config.accent), ink = "#1D1D1F";
    return {
      "--accent": config.accent,
      "--on-accent": L > 0.205 ? ink : "#FFFFFF", // same rule as lib/ai-chat/shared.ts onAccent
      "--accent-shadow": rgba(config.accent, 0.38),
      "--chip-text": dark ? (L < 0.12 ? "#F5F5F7" : config.accent) : (L > 0.3 ? ink : config.accent),
      "--chip-border": dark ? "rgba(255,255,255,.18)" : rgba(L > 0.3 ? ink : config.accent, 0.22),
      "--chip-bg": dark ? "rgba(255,255,255,.06)" : "rgba(255,255,255,.7)",
      "--link": dark ? "#F5F5F7" : (L > 0.3 ? ink : config.accent),
      "--glass": dark ? "rgba(28,28,30,.82)" : "rgba(255,255,255,.82)",
      "--solid": dark ? "#1C1C1E" : "#FFFFFF",
      "--text": dark ? "#F5F5F7" : ink,
      "--secondary": dark ? "#98989D" : "#6E6E73",
      "--bubble": dark ? "#2C2C2E" : "#E9E9EB",
      "--fill": dark ? "rgba(118,118,128,.24)" : "rgba(118,118,128,.12)",
      "--hairline": dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.1)",
      "--card": dark ? "#2C2C2E" : "#FFFFFF",
      "--card-tile": dark ? "#3A3A3C" : "#F2F2F7",
    };
  }

  var CSS = ":host{all:initial}*{box-sizing:border-box}" +
    ".root{font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;color:var(--text);font-size:15px;letter-spacing:-.012em}" +
    "button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;padding:0}a{color:inherit}" +
    ".press{transition:transform .12s ease-out,background-color .2s,opacity .2s}.press:active{transform:scale(.96)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}" +
    ".launch{position:fixed;bottom:24px;width:60px;height:60px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:flex;align-items:center;justify-content:center;box-shadow:0 12px 28px var(--accent-shadow),0 2px 6px rgba(15,23,42,.12);z-index:2147483646}" +
    ".label{position:fixed;bottom:36px;height:36px;padding:0 16px;border-radius:18px;background:var(--solid);color:var(--text);font-size:14px;font-weight:500;display:flex;align-items:center;box-shadow:0 8px 24px rgba(15,23,42,.14),inset 0 0 0 .5px var(--hairline);z-index:2147483646;animation:fade .3s ease both;cursor:pointer}" +
    ".right .launch{right:24px}.left .launch{left:24px}.right .label{right:96px}.left .label{left:96px}" +
    ".launch .ic{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;transition:opacity .14s ease,transform .14s ease}.launch .ic-down{opacity:0;transform:rotate(-90deg) scale(.5)}.launch.open .ic-down{opacity:1;transform:none}.launch.open .ic-chat{opacity:0;transform:rotate(90deg) scale(.5)}" +
    ".scrim{display:none}" +
    ".panel{position:fixed;bottom:104px;width:400px;height:min(660px,calc(100dvh - 128px));border-radius:28px;background:var(--glass);-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);box-shadow:0 32px 80px rgba(15,23,42,.22),0 6px 18px rgba(15,23,42,.08),inset 0 0 0 .5px var(--hairline);display:flex;flex-direction:column;overflow:hidden;z-index:2147483647;animation:panel-in .52s cubic-bezier(.32,.72,0,1) both}" +
    ".right .panel{right:24px;transform-origin:calc(100% - 30px) calc(100% + 50px)}.left .panel{left:24px;transform-origin:30px calc(100% + 50px)}" +
    ".panel.closing{animation:panel-out .28s cubic-bezier(.32,.72,0,1) both}" +
    "@keyframes panel-in{from{opacity:0;transform:translateY(16px) scale(.9);filter:blur(8px)}to{opacity:1;transform:none;filter:none}}@keyframes panel-out{to{opacity:0;transform:translateY(12px) scale(.92);filter:blur(6px)}}@keyframes fade{from{opacity:0}}@keyframes msg-in{from{opacity:0;transform:translateY(8px) scale(.98)}}@keyframes sheet-in{from{transform:translateY(100%)}to{transform:none}}" +
    ".grab{display:none}header{display:flex;align-items:center;gap:12px;padding:16px 16px 12px 18px;border-bottom:.5px solid var(--hairline)}" +
    ".avatar{width:40px;height:40px;border-radius:50%;background:var(--accent);color:var(--on-accent);font-size:17px;font-weight:600;display:flex;align-items:center;justify-content:center;position:relative;flex:none;overflow:visible}.avatar.logo{background:var(--card);box-shadow:inset 0 0 0 .5px var(--hairline)}.avatar img{width:100%;height:100%;border-radius:50%;object-fit:contain;padding:3px;box-sizing:border-box}.avatar i{position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;background:#34C759;box-shadow:0 0 0 2.5px var(--solid)}" +
    ".title{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}.title b{font-size:17px;font-weight:600;letter-spacing:-.022em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.title span{font-size:13px;color:var(--secondary)}" +
    ".round{width:32px;height:32px;border-radius:50%;background:var(--fill);color:var(--secondary);display:flex;align-items:center;justify-content:center;flex:none}" +
    ".log{flex:1;overflow-y:auto;padding:16px 16px 8px;display:flex;flex-direction:column;gap:8px;scrollbar-width:none;overscroll-behavior:contain}.log::-webkit-scrollbar{display:none}.log>*{flex-shrink:0}" +
    ".stamp{align-self:center;font-size:12px;color:var(--secondary);font-weight:500;margin-bottom:4px}.sys{align-self:center;font-size:12px;color:var(--secondary);text-align:center;padding:2px 12px}" +
    ".m{animation:msg-in .38s cubic-bezier(.32,.72,0,1) both}" +
    ".bot{align-self:flex-start;max-width:86%;display:flex;flex-direction:column;gap:8px}.bubble{background:var(--bubble);border-radius:20px 20px 20px 6px;padding:10px 14px;line-height:1.38;white-space:pre-wrap;word-wrap:break-word;unicode-bidi:plaintext}" +
    ".who{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--secondary);margin-bottom:-2px}.who i{width:26px;height:26px;border-radius:50%;background:var(--accent);color:var(--on-accent);font-style:normal;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}" +
    ".user{align-self:flex-end;max-width:78%;background:var(--accent);color:var(--on-accent);border-radius:20px 20px 6px 20px;padding:10px 14px;line-height:1.38;white-space:pre-wrap;word-wrap:break-word;unicode-bidi:plaintext}.meta{align-self:flex-end;font-size:11px;color:var(--secondary);margin-top:-2px}" +
    ".chips{display:flex;flex-wrap:wrap;gap:6px}.chip{height:34px;padding:0 14px;border-radius:17px;border:1px solid var(--chip-border);background:var(--chip-bg);color:var(--chip-text);font-size:14px;font-weight:500;display:inline-flex;align-items:center;text-decoration:none;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".typing{align-self:flex-start;background:var(--bubble);border-radius:20px 20px 20px 6px;padding:13px 14px;display:flex;gap:4px}.typing span{width:7px;height:7px;border-radius:50%;background:var(--secondary);opacity:.4;animation:dot 1.2s infinite}.typing span:nth-child(2){animation-delay:.15s}.typing span:nth-child(3){animation-delay:.3s}@keyframes dot{30%{opacity:1;transform:translateY(-2px)}}" +
    ".card{width:100%;max-width:300px;border-radius:20px;background:var(--card);box-shadow:0 1px 3px rgba(15,23,42,.08),inset 0 0 0 .5px var(--hairline);overflow:hidden}" +
    ".carousel{display:flex;align-items:stretch;gap:10px;width:calc(100% + 32px);box-sizing:border-box;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 16px;padding:2px 16px 6px;margin:0 -16px;scrollbar-width:none;overscroll-behavior-x:contain;position:relative}.carousel::-webkit-scrollbar{display:none}.carousel>*{scroll-snap-align:start;flex:none}" +
    ".cwrap{position:relative;width:100%;min-width:0;align-self:stretch}.cnext{position:absolute;right:-4px;top:80px;width:30px;height:30px;border-radius:50%;background:var(--card);color:var(--link);box-shadow:0 2px 8px rgba(15,23,42,.18),inset 0 0 0 .5px var(--hairline);display:none;align-items:center;justify-content:center;z-index:1}@media(hover:hover){.cwrap.has-more .cnext{display:flex}}" +
    ".product{width:200px;border-radius:18px;overflow:hidden;background:var(--card);box-shadow:0 1px 3px rgba(15,23,42,.08),inset 0 0 0 .5px var(--hairline);text-decoration:none;color:var(--text);display:flex;flex-direction:column}.product .ph{height:120px;background:var(--card-tile) center/cover no-repeat}.product .ph.none{height:56px;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;color:var(--secondary)}.product .tx{padding:10px 12px 12px;display:flex;flex-direction:column;gap:2px;flex:1}.product .dt{margin-bottom:6px}.product .vw{margin-top:auto}.product .nm{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.product .pr{font-size:15px;font-weight:600}.product .dt{font-size:12px;color:var(--secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.product .vw{margin-top:auto;height:30px;border-radius:15px;background:var(--fill);color:var(--link);font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center}" +
    ".more{width:120px;border-radius:18px;background:var(--fill);color:var(--link);font-size:14px;font-weight:600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-decoration:none;min-height:200px}" +
    ".single{width:100%;border-radius:20px;overflow:hidden;background:var(--card);box-shadow:0 1px 3px rgba(15,23,42,.08),inset 0 0 0 .5px var(--hairline)}.single .ph{height:170px;background:var(--card-tile) center/cover no-repeat}.single .thumbs{display:flex;gap:6px;padding:8px 12px 0}.single .thumbs span{flex:1;height:44px;border-radius:10px;background:var(--card-tile) center/cover no-repeat}.single .hd{display:flex;justify-content:space-between;gap:8px;padding:10px 14px 0;font-size:17px;font-weight:600}.single .specs{display:flex;gap:14px;padding:8px 14px 0;font-size:11px;color:var(--secondary)}.single .specs b{display:block;color:var(--text);font-size:13px}.single .btns{display:flex;gap:8px;padding:12px 14px 14px}.single .btns a,.single .btns button{flex:1;height:36px;border-radius:18px;font-size:14px;font-weight:600;display:flex;align-items:center;justify-content:center;text-decoration:none}.single .btns .pri{background:var(--accent);color:var(--on-accent)}.single .btns .sec{background:var(--fill);color:var(--link)}" +
    ".quick{display:flex;gap:6px;padding:4px 16px 8px;overflow-x:auto;scrollbar-width:none}.quick::-webkit-scrollbar{display:none}.quick .chip{flex:none}" +
    "footer{padding:8px 12px 10px;display:flex;flex-direction:column;gap:8px}form{display:flex;align-items:center;gap:8px;margin:0}.field{flex:1;height:40px;border-radius:20px;background:var(--fill);box-shadow:inset 0 0 0 .5px var(--hairline);display:flex;align-items:center;padding:0 16px}.field input{border:0;outline:none;background:transparent;font:inherit;color:var(--text);width:100%}.field input::placeholder{color:var(--secondary)}" +
    ".send{width:36px;height:36px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:flex;align-items:center;justify-content:center;flex:none}.send:disabled{opacity:.4}.powered{align-self:center;font-size:11px;color:var(--secondary)}.powered a{color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:2px}.powered a:hover{text-decoration:underline}" +
    "form.contact{display:flex;flex-direction:column;align-items:stretch;gap:8px;padding:12px;background:var(--card);border-radius:20px;box-shadow:inset 0 0 0 .5px var(--hairline);width:280px;max-width:100%}.contact input{height:38px;border-radius:19px;background:var(--fill);border:0;outline:none;padding:0 14px;font:inherit;font-size:14px;color:var(--text);width:100%}.contact input::placeholder{color:var(--secondary)}.contact button{height:38px;border-radius:19px;padding:0 16px;width:100%;background:var(--accent);color:var(--on-accent);font-size:14px;font-weight:600;display:flex;align-items:center;justify-content:center;margin-top:2px}" +
    ".err{align-self:center;font-size:12px;color:#FF3B30;text-align:center}" +
    ".w{animation:wfade .28s ease both}@keyframes wfade{from{opacity:0}}" +
    "header .acts{display:flex;gap:6px}.confirm{position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding:16px;background:rgba(0,0,0,.18);z-index:2;animation:fade .2s ease both}.confirm[hidden]{display:none}.cbox{width:100%;max-width:320px;border-radius:20px;background:var(--card);box-shadow:0 12px 32px rgba(15,23,42,.18),inset 0 0 0 .5px var(--hairline);padding:16px;display:flex;flex-direction:column;gap:6px;animation:msg-in .32s cubic-bezier(.32,.72,0,1) both}.cbox b{font-size:15px}.cbox span{font-size:13px;color:var(--secondary);line-height:1.4}.cacts{display:flex;gap:8px;margin-top:8px}.cacts button{flex:1;height:38px;border-radius:19px;font-size:14px;font-weight:600;background:var(--fill);color:var(--text)}.cacts .ok{background:var(--accent);color:var(--on-accent)}" +
    "@media (max-width:900px){.panel{height:min(620px,calc(100dvh - 120px))}}" +
    "@media (max-width:640px){.scrim{display:block;position:fixed;inset:0;background:rgba(0,0,0,.28);z-index:2147483646;animation:fade .3s ease both}.right .panel,.left .panel{left:0;right:0;bottom:0;width:100%;height:calc(100dvh - 12px);border-radius:28px 28px 0 0;animation:sheet-in .5s cubic-bezier(.32,.72,0,1) both;transform-origin:center bottom}.panel.closing{animation:panel-out .25s ease both}.grab{display:block;width:36px;height:5px;border-radius:3px;background:rgba(120,120,128,.35);margin:8px auto 0}header{padding-top:6px}footer{padding-bottom:max(10px,env(safe-area-inset-bottom))}.field input,.contact input{font-size:16px}.launch{width:52px;height:52px;bottom:20px}.right .launch{right:16px}.left .launch{left:16px}.open .launch,.open .label{display:none}.right .label{right:76px;bottom:28px}.left .label{left:76px;bottom:28px}}" +
    "@media (prefers-reduced-motion:reduce){.panel,.right .panel,.left .panel,.m{animation:fade .2s ease both}.panel.closing{animation:none;opacity:0}.press:active{transform:none}.typing span{animation:none;opacity:.6}.w{animation:none}.launch .ic{transition:none}}" +
    "@media (prefers-reduced-transparency:reduce){.panel{background:var(--solid);-webkit-backdrop-filter:none;backdrop-filter:none}}" +
    "@media (prefers-contrast:more){.panel{box-shadow:0 0 0 1.5px var(--text)}.bubble{box-shadow:inset 0 0 0 1px var(--secondary)}}";

  var ICON = {
    chat: '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.6 1.3 4.9 3.4 6.5-.1 1.3-.6 2.6-1.6 3.6 2 0 3.8-.8 5-1.8 1 .3 2.1.4 3.2.4 5.5 0 10-3.9 10-8.7S17.5 3 12 3z"/></svg>',
    down: function (s) { return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'; },
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    restart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
    right: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    phone: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:7px;flex:none"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.8 2.1z"/></svg>',
    mail: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:7px;flex:none"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  };

  /* ---------- state ---------- */
  var host, shadow, root;
  var open = false, lastFocus = null, mounted = false, hidden = false;
  // The site's plan hit its conversations-per-day cap mid-visit: the server
  // answered the first message with 402 limit_reached. New chats wait for
  // tomorrow; the composer locks and the visitor gets the business contact.
  var limited = false;
  var messages = []; // {role:'bot'|'user'|'human'|'sys'|'meta'|'typing'|'err'|'contact', text, parts, name, seq}
  var conversationId = null, status = "ai", humanName = null, lastSeq = 0, sending = false, started = false;
  var listeners = {};
  var events = null, eventsTimer = null;

  function emit(name, detail) { (listeners[name] || []).forEach(function (fn) { try { fn(detail); } catch (e) {} }); }
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function safeUrl(u) { try { var p = new URL(String(u), location.href); return p.protocol === "http:" || p.protocol === "https:" ? p.href : null; } catch (e) { return null; } }

  /* ---------- new chat: forget this window's conversation (the business keeps its copy) ---------- */
  function restartChat() {
    if (events) { events.close(); events = null; }
    clearTimeout(eventsTimer);
    if (revealRaf) cancelAnimationFrame(revealRaf);
    revealRaf = null; current = null; finalize = null; sending = false;
    conversationId = null; started = false; starting = null; loadingHistory = false;
    status = "ai"; humanName = null; lastSeq = 0; pendingMeta = [];
    if (!token) store.del("agencychat:cid:" + KEY);
    freshStart = true;
    messages = [{ role: "bot", text: config.welcome }];
    if (config.behavior.askContactFirst && !identifyData && !token) messages.push({ role: "contact" });
    var c = shadow.querySelector(".confirm");
    if (c) c.hidden = true;
    animated = 0;
    render();
    emit("restart", {});
    var i = shadow.querySelector('input[name="q"]');
    if (i) i.focus({ preventScroll: true });
  }

  /* ---------- booking: behave like the site's own Book button ---------- */
  var trimSlash = function (u) { return String(u || "").replace(/\/$/, ""); };
  function isBookingUrl(u) { return !!config.bookingUrl && trimSlash(u) === trimSlash(config.bookingUrl); }
  function bookNow(url) {
    emit("book", { url: url });
    // 1. A site-provided hook wins (custom booking modals).
    if (typeof window.AgencyChatBook === "function") { try { window.AgencyChatBook(url); return; } catch (e) {} }
    // 2. The page's own Book button ([data-book]): its script runs (ShopGenie modal, etc.), else its link opens.
    var el = document.querySelector("[data-book]");
    if (el && typeof el.click === "function") { el.click(); return; }
    // 3. Plain booking page.
    window.open(url, "_blank", "noopener");
  }

  /* ---------- rendering ---------- */
  function applyTheme() {
    var vars = themeVars();
    Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); });
    root.className = "root " + config.position + (open ? " open" : "");
  }
  function renderPart(p) {
    if (!p || typeof p !== "object") return "";
    if (p.type === "choices" && Array.isArray(p.options)) return '<div class="chips">' + p.options.slice(0, 4).map(function (o) { return '<button class="chip press" data-say="' + esc(o) + '">' + esc(o) + "</button>"; }).join("") + "</div>";
    if (p.type === "links" && Array.isArray(p.items)) return '<div class="chips">' + p.items.slice(0, 4).map(function (it) {
      var u = safeUrl(it.url);
      if (!u) return "";
      if (isBookingUrl(u)) return '<button class="chip press" data-book-url="' + esc(u) + '">' + esc(it.label) + " ↗</button>";
      return '<a class="chip press" href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(it.label) + " ↗</a>";
    }).join("") + "</div>";
    if (p.type === "contact" && (p.phone || p.email)) {
      var tel = String(p.phone || "").replace(/[^\d+]/g, ""), mail = String(p.email || "").trim();
      var okMail = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(mail);
      return '<div class="chips">' +
        (tel.replace(/\D/g, "").length >= 7 ? '<a class="chip press" href="tel:' + esc(tel) + '">' + ICON.phone + esc(String(p.phone)) + "</a>" : "") +
        (okMail ? '<a class="chip press" href="mailto:' + esc(mail) + '">' + ICON.mail + esc(mail) + "</a>" : "") + "</div>";
    }
    if (p.type === "products" && Array.isArray(p.items)) {
      var more = p.moreUrl && safeUrl(p.moreUrl);
      return '<div class="cwrap' + (p.items.length > 1 ? " has-more" : "") + '"><div class="carousel" role="list" aria-label="' + esc(p.label || "Products") + '">' + p.items.slice(0, 10).map(function (it) {
        var u = safeUrl(it.url), img = safeUrl(it.image);
        var inner = (img ? '<div class="ph" style="background-image:url(&quot;' + esc(img) + '&quot;)"></div>' : '<div class="ph none" aria-hidden="true">' + esc(String(it.name || "?").trim().charAt(0).toUpperCase()) + "</div>") + '<div class="tx"><span class="nm">' + esc(it.name) + '</span><span class="pr">' + esc(it.price) + '</span><span class="dt">' + esc(it.details) + '</span><span class="vw">View</span></div>';
        return u ? '<a class="product press" role="listitem" href="' + esc(u) + '" target="_blank" rel="noopener">' + inner + "</a>" : '<div class="product" role="listitem">' + inner + "</div>";
      }).join("") + (more ? '<a class="more press" href="' + esc(more) + '" target="_blank" rel="noopener"><span class="round" style="background:var(--card);color:var(--link)">' + ICON.right + "</span>See all " + esc(p.total) + "</a>" : "") + '</div><button class="cnext press" data-next aria-label="More products">' + ICON.right + "</button></div>";
    }
    if (p.type === "product" && p.item) {
      var it = p.item, u2 = safeUrl(it.url), img2 = safeUrl(it.image);
      var thumbs = (p.images || []).slice(0, 4).map(safeUrl).filter(Boolean);
      var btns = (p.buttons || []).slice(0, 3).map(function (b, i) {
        var cls = i === 0 ? "pri press" : "sec press";
        if (b.url && safeUrl(b.url)) return '<a class="' + cls + '" href="' + esc(safeUrl(b.url)) + '" target="_blank" rel="noopener">' + esc(b.label) + "</a>";
        if (b.say) return '<button class="' + cls + '" data-say="' + esc(b.say) + '">' + esc(b.label) + "</button>";
        return "";
      }).join("");
      return '<div class="single">' + (img2 ? '<div class="ph" style="background-image:url(&quot;' + esc(img2) + '&quot;)"></div>' : "") +
        (thumbs.length > 1 ? '<div class="thumbs">' + thumbs.map(function (t) { return '<span style="background-image:url(&quot;' + esc(t) + '&quot;)"></span>'; }).join("") + "</div>" : "") +
        '<div class="hd"><span>' + esc(it.name) + "</span><span>" + esc(it.price) + "</span></div>" +
        ((p.specs || []).length ? '<div class="specs">' + p.specs.slice(0, 3).map(function (s) { return "<span>" + esc(s.label) + "<b>" + esc(s.value) + "</b></span>"; }).join("") + "</div>" : "") +
        (btns ? '<div class="btns">' + btns + "</div>" : (u2 ? '<div class="btns"><a class="pri press" href="' + esc(u2) + '" target="_blank" rel="noopener">View</a></div>' : "")) + "</div>";
    }
    return "";
  }
  function renderMessage(m, last) {
    var anim = last ? " m" : "";
    if (m.role === "user") return '<div class="user' + anim + '" dir="auto">' + esc(m.text) + "</div>";
    if (m.role === "typing") return '<div class="typing m" aria-label="Assistant is typing"><span></span><span></span><span></span></div>';
    if (m.role === "loading") return '<div class="typing" aria-label="Loading your conversation"><span></span><span></span><span></span></div>';
    if (m.role === "meta") return '<span class="meta">' + esc(m.text) + "</span>";
    if (m.role === "sys") return '<span class="sys">' + esc(m.text) + "</span>";
    if (m.role === "err") return '<span class="err">' + esc(m.text) + "</span>";
    if (m.role === "contact") return '<div class="bot' + anim + '"><form class="contact" data-contact><input name="name" placeholder="Your name" autocomplete="name" required><input name="phone" type="tel" placeholder="Phone number" autocomplete="tel" required><button type="submit" class="press">Start chat</button></form></div>';
    // One row of answer buttons per reply: a repeated choices part keeps only the last one.
    var list = m.parts || [], lastChoices = -1;
    list.forEach(function (p, i) { if (p && p.type === "choices") lastChoices = i; });
    var parts = m.streaming ? "" : list.map(function (p, i) { if (p && p.type === "choices" && i !== lastChoices) return ""; return p.type === "products" ? renderPart(p) : (renderPart(p) ? '<div class="bot">' + renderPart(p) + "</div>" : ""); }).join("");
    var who = m.role === "human" ? '<span class="who"><i>' + esc((m.name || "T")[0]).toUpperCase() + "</i>" + esc(m.name || "The team") + "</span>" : "";
    var text = m.streaming ? m.shown || "" : m.text;
    // A reply that opened with a tool part has no words yet: keep the typing dots as the last row until the first delta.
    if (m.streaming && m.pendingText) return "";
    return (text || m.streaming ? '<div class="bot' + anim + '">' + who + '<div class="bubble" dir="auto" data-mid="' + esc(m.id || "") + '"' + (m.streaming ? ' data-streaming="1"' : "") + ">" + esc(text) + "</div></div>" : "") + parts;
  }
  // The shell (scrim, panel, launcher) is built once per open so the grow-in
  // animation plays once; later changes patch the log, header and launcher only.
  var shellOpen = null, shellHidden = null, shellPos = null, animated = 0;
  function render() {
    if (!mounted) return;
    applyTheme();
    var needShell = shellOpen !== open || shellHidden !== hidden || shellPos !== config.position || !root.firstChild;
    if (needShell) {
      buildShell();
      shellOpen = open; shellHidden = hidden; shellPos = config.position;
      animated = open ? Math.max(0, messages.length - 1) : messages.length;
    }
    if (open) { updateHeader(); updateLog(); updateQuick(); updateComposer(); }
    updateLauncher();
  }
  function buildShell() {
    root.innerHTML =
      (open ? '<div class="scrim" data-close></div>' +
        '<section class="panel" role="dialog" aria-modal="false" aria-label="Chat with ' + esc(config.name) + '">' +
        '<div class="grab" aria-hidden="true"></div>' +
        '<header><span class="avatar"></span><span class="title"><b></b><span></span></span><span class="acts">' +
        '<button class="round press" data-restart aria-label="Start a new chat" title="New chat">' + ICON.restart + "</button>" +
        '<button class="round press" data-close aria-label="Minimize chat">' + ICON.down(14) + "</button></span></header>" +
        '<div class="confirm" hidden role="alertdialog" aria-label="Start a new chat?"><div class="cbox"><b>Start a new chat?</b><span>This conversation will be cleared from this window. Anything you already sent stays with the business.</span><div class="cacts"><button class="press" data-restart-cancel>Keep chatting</button><button class="ok press" data-restart-ok>Start new</button></div></div></div>' +
        '<div class="log" aria-live="polite"><span class="stamp">Today</span><div class="msgs" style="display:contents"></div></div>' +
        '<div class="quick"></div>' +
        '<footer><form data-composer><label class="field"><input name="q" dir="auto" placeholder="Message" aria-label="Message" autocomplete="off" enterkeyhint="send" maxlength="2000"></label><button class="send press" aria-label="Send">' + ICON.up + "</button></form>" +
        '<span class="powered">AI assistant \u00b7 Powered by <a href="https://www.alisamadii.com" target="_blank" rel="noopener">Ali Samadi Agency</a></span>' + "</footer></section>" : "") +
      (hidden ? "" : '<span class="label press" data-toggle></span><button class="launch press" data-toggle><span class="ic ic-chat">' + ICON.chat + '</span><span class="ic ic-down">' + ICON.down(22) + "</span></button>");
    if (open) { var log = shadow.querySelector(".msgs"); if (log) log.innerHTML = messages.map(function (m, i) { return renderMessage(m, false); }).join(""); }
  }
  function updateHeader() {
    var avatar = shadow.querySelector(".avatar"), title = shadow.querySelector(".title b"), sub = shadow.querySelector(".title span");
    if (!avatar) return;
    var logo = config.logoUrl && safeUrl(config.logoUrl);
    var html = (logo ? '<img src="' + esc(config.logoUrl) + '" alt="">' : esc(config.initial)) + "<i></i>";
    if (avatar.innerHTML !== html) avatar.innerHTML = html;
    avatar.classList.toggle("logo", !!logo);
    if (title.textContent !== config.name) title.textContent = config.name;
    var subtitle = status === "human" && humanName ? humanName + " is here" : config.status;
    if (sub.textContent !== subtitle) sub.textContent = subtitle;
    shadow.querySelector(".panel").setAttribute("aria-label", "Chat with " + config.name);
  }
  function updateLog() {
    var log = shadow.querySelector(".msgs");
    if (!log) return;
    // Only messages added since the last paint animate in.
    log.innerHTML = messages.map(function (m, i) { return renderMessage(m, i >= animated); }).join("");
    animated = messages.length;
    scrollLog();
  }
  function updateQuick() {
    var quick = shadow.querySelector(".quick");
    if (!quick) return;
    var show = !messages.some(function (m) { return m.role === "user" || m.role === "loading"; }) && config.suggestions.length && !messages.some(function (m) { return m.role === "contact"; });
    var html = show ? config.suggestions.slice(0, 4).map(function (s2) { return '<button class="chip press" data-say="' + esc(s2) + '">' + esc(s2) + "</button>"; }).join("") : "";
    if (quick.innerHTML !== html) quick.innerHTML = html;
    quick.style.display = show ? "" : "none";
  }
  function updateComposer() {
    var send = shadow.querySelector(".send");
    if (send) send.disabled = !!sending || limited;
    var q = shadow.querySelector('input[name="q"]');
    if (q) { q.disabled = limited; if (limited) q.placeholder = "Chat is closed for today"; }
  }
  function updateLauncher() {
    var launch = shadow.querySelector(".launch"), label = shadow.querySelector(".label");
    if (!launch) return;
    launch.classList.toggle("open", open);
    launch.setAttribute("aria-label", open ? "Close chat" : "Open chat");
    launch.setAttribute("aria-expanded", String(open));
    if (label) {
      var showLabel = !open && config.launcherStyle === "label" && config.launcherLabel;
      label.style.display = showLabel ? "" : "none";
      if (showLabel && label.textContent !== config.launcherLabel) label.textContent = config.launcherLabel;
    }
  }
  function scrollLog() { var el = shadow.querySelector(".log"); if (el) el.scrollTop = el.scrollHeight; }
  /* ---------- streamed text: reveal a few characters per frame, each chunk fades in ---------- */
  var revealRaf = null;
  var reduceMotion = function () { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function revealTick(finish) {
    revealRaf = null;
    if (!current || !current.streaming) return;
    var target = current.text, shown = current.shown || "";
    if (shown.length < target.length) {
      var left = target.length - shown.length;
      var n = reduceMotion() ? left : Math.max(2, Math.ceil(left / (finish ? 4 : 14)));
      var chunk = target.slice(shown.length, shown.length + n);
      current.shown = shown + chunk;
      var el = shadow.querySelector('.msgs .bubble[data-streaming]');
      if (el) { el.innerHTML = esc(shown) + '<span class="w">' + esc(chunk) + "</span>"; scrollLog(); } else render();
    }
    if (current.shown.length < current.text.length) revealRaf = requestAnimationFrame(function () { revealTick(finish); });
    else if (finish) finish();
  }
  function scheduleReveal() { if (!revealRaf) revealRaf = requestAnimationFrame(function () { revealTick(); }); }
  function finishReveal(cb) {
    if (revealRaf) cancelAnimationFrame(revealRaf);
    revealRaf = null;
    if (!current || !current.streaming || (current.shown || "").length >= current.text.length) return cb();
    revealTick(cb);
  }

  function restoreFocus() {
    // Back to where the visitor was, else the launcher (keyboard users land somewhere sensible).
    var target = lastFocus && lastFocus !== document.body && lastFocus.focus ? lastFocus : shadow.querySelector(".launch");
    if (target && target.focus) target.focus({ preventScroll: true });
  }
  function setOpen(v, opts) {
    opts = opts || {};
    if (!v && open) {
      var panel = shadow.querySelector(".panel");
      if (panel && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        panel.classList.add("closing");
        panel.addEventListener("animationend", function () { open = false; render(); emit("close"); restoreFocus(); }, { once: true });
        store.sset("agencychat:open:" + KEY, "0");
        return;
      }
      open = false; render(); emit("close"); restoreFocus();
      store.sset("agencychat:open:" + KEY, "0");
      return;
    }
    if (v && !open) { lastFocus = document.activeElement; open = true; render(); emit("open"); store.sset("agencychat:open:" + KEY, "1"); if (token || store.get("agencychat:cid:" + KEY)) ensureConversation(); if (!opts.noFocus) { var i = shadow.querySelector('input[name="q"]'); if (i) i.focus({ preventScroll: true }); } }
  }

  /* ---------- transport ---------- */
  function body(extra) { var b = token ? { token: token } : { key: key }; b.visitorId = visitorId; for (var k in extra) b[k] = extra[k]; return b; }
  function qs(extra) { var p = new URLSearchParams(token ? { token: token } : { key: key }); p.set("vid", visitorId); for (var k in extra) p.set(k, extra[k]); return p.toString(); }

  var starting = null; // the in-flight start, so open + first send share one request
  var loadingHistory = false;
  var freshStart = false; // set by "new chat": the next start closes the old conversation
  function ensureConversation() {
    if (preview || conversationId) return Promise.resolve();
    if (starting) return starting;
    started = true;
    var saved = token ? null : store.get("agencychat:cid:" + KEY);
    var p = saved ? fetch(API + "/api/widget/conversations/" + saved + "?" + qs()).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null);
    starting = p.then(function (existing) {
      if (existing && existing.conversationId) return existing;
      return fetch(API + "/api/widget/conversations", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body({ page: location.pathname, identify: identifyData || undefined, fresh: freshStart || undefined })) })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    }).then(function (c) {
      starting = null; freshStart = false;
      if (loadingHistory) { loadingHistory = false; messages = [{ role: "bot", text: config.welcome }]; render(); }
      if (!c || !c.conversationId) { started = false; return; }
      conversationId = c.conversationId; status = c.status || "ai"; humanName = c.humanName || null;
      if (!token) store.set("agencychat:cid:" + KEY, conversationId);
      if (c.messages && c.messages.length) {
        messages = [{ role: "bot", text: config.welcome }];
        c.messages.forEach(function (m) {
          lastSeq = Math.max(lastSeq, m.seq || 0);
          if (m.role === "visitor") messages.push({ role: "user", text: m.text });
          else if (m.role === "assistant") { messages.push({ role: "bot", text: m.text, parts: dropChoices(m.parts) }); pushMetas(m.parts); }
          else if (m.role === "human") messages.push({ role: "human", text: m.text, name: m.name });
          else if (m.role === "system") sysFromParts(m.parts, m.name);
        });
        render();
      }
      listen();
    });
    return starting;
  }
  function dropChoices(parts) { return (parts || []).filter(function (p) { return p && p.type !== "choices" && p.type !== "meta" && p.type !== "handoff"; }); }
  function pushMetas(parts) { (parts || []).forEach(function (p) { if (p && p.type === "meta") messages.push({ role: "meta", text: p.text }); }); }
  function sysFromParts(parts, name) {
    (parts || []).forEach(function (p) {
      if (!p || p.type !== "handoff") return;
      if (p.event === "joined") { status = "human"; humanName = p.name || name || "The team"; messages.push({ role: "sys", text: humanName + " from " + config.name + " joined" }); }
      if (p.event === "left") { status = "ai"; humanName = null; messages.push({ role: "sys", text: "Back to the assistant" }); }
    });
  }
  function stripChoices() { messages.forEach(function (m) { if (m.role === "bot" && m.parts) m.parts = m.parts.filter(function (p) { return p.type !== "choices"; }); }); }

  var identifyData = null;
  function say(text) {
    text = String(text || "").trim();
    if (!text || sending || preview || limited) { if (preview && text) previewReply(text); return; }
    stripChoices();
    messages.push({ role: "user", text: text });
    messages.push({ role: "typing" });
    sending = true; render(); emit("message", { role: "visitor", text: text });
    ensureConversation().then(function () {
      if (!conversationId) throw new Error("offline");
      return fetch(API + "/api/widget/conversations/" + conversationId + "/messages", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body({ text: text })) });
    }).then(function (res) {
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (j) { var err = new Error(j.error || "Something went wrong."); err.code = j.code; throw err; });
      return readSse(res, onStreamEvent);
    }).catch(function (e) {
      removeTyping(); current = null;
      if (e && e.code === "limit_reached") {
        // Not an error to the visitor: a normal reply with the business contact.
        limited = true;
        var c = config.contact || {};
        messages.push({ role: "bot", text: e.message, parts: (c.phone || c.email) ? [{ type: "contact", phone: c.phone, email: c.email }] : [] });
        return;
      }
      messages.push({ role: "err", text: e && e.message === "offline" ? "Can't reach the assistant right now." : (e && e.message) || "Something went wrong." });
    }).then(function () { return finalize || null; }).then(function () {
      finalize = null;
      // A stream that ended without `done` (dropped connection): settle what we have.
      if (current) { current.streaming = false; current.parts = current.pending || []; delete current.pending; current = null; }
      removeTyping(); sending = false; render();
    });
  }
  var current = null;
  function removeTyping() { messages = messages.filter(function (m) { return m.role !== "typing"; }); }
  function onStreamEvent(ev) {
    if (ev.type === "text.delta") {
      if (!current) { removeTyping(); current = { role: "bot", text: "", shown: "", parts: [], pending: [], streaming: true }; messages.push(current); render(); }
      else if (current.pendingText) { delete current.pendingText; removeTyping(); render(); }
      current.text += ev.text;
      scheduleReveal();
    } else if (ev.type === "text.replace") {
      if (current) { current.text = ev.text || ""; current.shown = ""; render(); }
    } else if (ev.type === "part") {
      if (ev.part && ev.part.type === "meta") { pendingMeta.push(ev.part.text); return; }
      if (ev.part && ev.part.type === "handoff") { if (ev.part.event === "requested") emit("handoff", {}); return; }
      // Buttons and cards wait for the words: they show under the finished text. The message is already in
      // its place in the list (after the visitor's), so the live text can never land in an older bubble.
      if (!current) { current = { role: "bot", text: "", shown: "", parts: [], pending: [], streaming: true, pendingText: true }; messages.push(current); }
      current.pending.push(ev.part);
    } else if (ev.type === "done") {
      var msg = current;
      if (msg && msg.pendingText) { delete msg.pendingText; removeTyping(); }
      if (!msg && ev.text) { msg = { role: "bot", text: ev.text, shown: "", parts: [], pending: [], streaming: true }; removeTyping(); messages.push(msg); current = msg; render(); }
      if (msg && ev.text && msg.text !== ev.text) msg.text = ev.text;
      var metas = pendingMeta; pendingMeta = [];
      finalize = new Promise(function (resolve) { finishReveal(function () {
        if (msg) {
          msg.streaming = false;
          msg.parts = (msg.pending || []).concat(ev.parts && !msg.pending.length ? ev.parts.filter(function (p) { return p.type !== "meta" && p.type !== "handoff"; }) : []);
          delete msg.pending;
          emit("message", { role: "assistant", text: msg.text });
          if (metas.some(function (t) { return /Leads/.test(t); })) emit("lead", {});
        }
        metas.forEach(function (t) { messages.push({ role: "meta", text: t }); });
        removeTyping();
        current = null; render(); blip();
        resolve();
      }); });
    } else if (ev.type === "error") {
      removeTyping(); current = null;
      messages.push({ role: "err", text: ev.message || "Something went wrong." });
    }
  }
  var pendingMeta = [];
  var finalize = null; // resolves once the last reply has fully revealed
  function readSse(res, onEvent) {
    var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
    function handle(chunk) {
      buf += chunk;
      var idx;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        var raw = buf.slice(0, idx); buf = buf.slice(idx + 2);
        var data = raw.split("\n").filter(function (l) { return l.indexOf("data:") === 0; }).map(function (l) { return l.slice(5).trim(); }).join("\n");
        if (!data) continue;
        try { onEvent(JSON.parse(data)); } catch (e) {}
      }
    }
    return reader.read().then(function step(r) {
      if (r.done) { handle("\n\n"); return; }
      handle(dec.decode(r.value, { stream: true }));
      return reader.read().then(step);
    });
  }

  /* ---------- human replies: events stream ---------- */
  function listen() {
    if (preview || !conversationId || typeof EventSource === "undefined") return;
    if (events) { events.close(); events = null; }
    events = new EventSource(API + "/api/widget/conversations/" + conversationId + "/events?" + qs({ after: String(lastSeq) }));
    events.addEventListener("message", function (e) { try { var m = JSON.parse(e.data); if (m.seq) lastSeq = Math.max(lastSeq, m.seq); if (m.role === "human") { removeTyping(); messages.push({ role: "human", text: m.text, name: m.name }); render(); blip(); emit("message", { role: "human", text: m.text }); } } catch (x) {} });
    events.addEventListener("handoff.joined", function (e) { try { var m = JSON.parse(e.data); lastSeq = Math.max(lastSeq, m.seq || 0); status = "human"; humanName = m.name; messages.push({ role: "sys", text: m.name + " from " + config.name + " joined" }); render(); emit("handoff", { joined: true, name: m.name }); } catch (x) {} });
    events.addEventListener("handoff.left", function (e) { try { var m = JSON.parse(e.data); lastSeq = Math.max(lastSeq, m.seq || 0); status = "ai"; humanName = null; messages.push({ role: "sys", text: "Back to the assistant" }); render(); } catch (x) {} });
    events.addEventListener("ping", function () { reconnect(0); });
    events.onerror = function () { reconnect(3000); };
  }
  function reconnect(ms) { if (events) { events.close(); events = null; } clearTimeout(eventsTimer); eventsTimer = setTimeout(listen, ms); }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && conversationId && !events) listen(); if (document.visibilityState === "hidden" && events) { events.close(); events = null; } });

  /* ---------- sound ---------- */
  var ctx = null;
  function blip() {
    if (!open || !config.behavior.sound) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = 880; g.gain.value = 0.0001;
      o.connect(g); g.connect(ctx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      o.stop(ctx.currentTime + 0.2);
    } catch (e) {}
  }

  /* ---------- page rules ---------- */
  function glob(patterns, path) {
    var list = patterns.split(",").map(function (p) { return p.trim(); }).filter(Boolean);
    return list.some(function (p) {
      var re = new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*") + "/?$");
      return re.test(path);
    });
  }
  function checkPage() {
    var path = location.pathname;
    var show = (!PAGES || glob(PAGES, path)) && !(HIDE && glob(HIDE, path));
    if (show === !hidden) return;
    hidden = !show;
    if (hidden && open) { open = false; }
    render();
  }
  (function patchHistory() {
    ["pushState", "replaceState"].forEach(function (fn) {
      var orig = history[fn];
      if (!orig) return;
      history[fn] = function () { var r = orig.apply(this, arguments); setTimeout(function () { checkPage(); seen(); }, 0); return r; };
    });
    window.addEventListener("popstate", function () { checkPage(); seen(); });
  })();
  var seenPath = null;
  function seen() {
    if (preview || token || !key || hidden || seenPath === location.pathname) return;
    seenPath = location.pathname;
    try { fetch(API + "/api/widget/seen", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ key: key, path: location.pathname }), keepalive: true }).catch(function () {}); } catch (e) {}
    // Usage analytics: one script_loaded per browser session.
    if (!store.sget("agencychat:seen")) {
      store.sset("agencychat:seen", "1");
      try { fetch(API + "/api/scripts/seen", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ key: key, script: "chat-widget", vid: visitorId, path: location.pathname }), keepalive: true }).catch(function () {}); } catch (e) {}
    }
  }

  /* ---------- preview (hub Design tab): no network, scripted reply ---------- */
  function previewReply(text) {
    stripChoices();
    messages.push({ role: "user", text: text }); messages.push({ role: "typing" }); render();
    setTimeout(function () { removeTyping(); messages.push({ role: "bot", text: "This is a preview. Replies on your website come from your Knowledge.", parts: [{ type: "choices", options: config.suggestions.slice(0, 2) }] }); render(); }, 600);
  }

  /* ---------- mount ---------- */
  function mount() {
    if (mounted) return;
    host = document.createElement("div"); host.id = "agency-chat";
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = "<style>" + CSS + "</style><div class=\"root\"></div>";
    root = shadow.querySelector(".root");
    mounted = true;
    shadow.addEventListener("click", function (e) {
      var el = e.target.closest("[data-toggle],[data-close],[data-say],[data-next],[data-book-url],[data-restart],[data-restart-cancel],[data-restart-ok]");
      if (!el) return;
      if (el.hasAttribute("data-restart")) { var c = shadow.querySelector(".confirm"); if (c) { c.hidden = false; var ok = c.querySelector("[data-restart-cancel]"); if (ok) ok.focus(); } }
      else if (el.hasAttribute("data-restart-cancel")) { var c2 = shadow.querySelector(".confirm"); if (c2) c2.hidden = true; }
      else if (el.hasAttribute("data-restart-ok")) restartChat();
      else if (el.hasAttribute("data-book-url")) bookNow(el.getAttribute("data-book-url"));
      else if (el.hasAttribute("data-toggle")) setOpen(!open);
      else if (el.hasAttribute("data-close")) setOpen(false);
      else if (el.hasAttribute("data-next")) { var c = el.parentNode.querySelector(".carousel"); if (c) c.scrollBy({ left: 210, behavior: "smooth" }); }
      else say(el.getAttribute("data-say"));
    });
    shadow.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      if (f.hasAttribute("data-contact")) {
        var name = f.name.value.trim(), phone = f.phone.value.trim();
        if (!name || !phone) return;
        identifyData = { name: name, phone: phone };
        // The contact step isn't a message: suggestions stay available after it.
        messages = messages.filter(function (m) { return m.role !== "contact"; });
        messages.push({ role: "bot", text: "Thanks " + name.split(" ")[0] + ". How can I help?" });
        started = false; conversationId = null; starting = null;
        render();
        ensureConversation();
        return;
      }
      var i = f.q; say(i.value); i.value = "";
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !open) return;
      var c = shadow.querySelector(".confirm");
      if (c && !c.hidden) { c.hidden = true; return; }
      setOpen(false);
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
  }

  function start() {
    messages = [{ role: "bot", text: config.welcome }];
    if (config.behavior.askContactFirst && !identifyData && !token) messages.push({ role: "contact" });
    checkPage();
    render();
    seen();
    // A returning visitor: fetch the saved chat now, so opening shows it at once (a loading line meanwhile).
    if (!preview && !token && store.get("agencychat:cid:" + KEY)) { loadingHistory = true; messages = [{ role: "loading" }]; ensureConversation(); }
    if (OPEN_ON_LOAD || (token && script.getAttribute("data-open") !== "false")) setOpen(true, { noFocus: !OPEN_ON_LOAD });
    // A reload mid-chat keeps the panel open (this tab only; a new tab starts closed).
    else if (!preview && !token && !hidden && store.sget("agencychat:open:" + KEY) === "1") setOpen(true, { noFocus: true });
    else if (config.behavior.autoOpenAfterSec != null && !preview && !store.get("agencychat:auto:" + KEY)) {
      setTimeout(function () { if (!open && !hidden) { store.set("agencychat:auto:" + KEY, "1"); setOpen(true, { noFocus: true }); } }, Math.max(0, config.behavior.autoOpenAfterSec) * 1000);
    }
  }

  function applyConfig(c) {
    if (!c || typeof c !== "object") return;
    for (var k in c) { if (k === "behavior" && c.behavior) { for (var b in c.behavior) config.behavior[b] = c.behavior[b]; } else if (c[k] !== undefined) config[k] = c[k]; }
    if (!config.initial && config.name) config.initial = config.name[0].toUpperCase();
    config.suggestions = Array.isArray(config.suggestions) ? config.suggestions : [];
  }
  function loadConfig() {
    if (preview) return Promise.resolve();
    var cacheKey = "agencychat:cfg:" + KEY;
    if (!token) {
      try { var cached = JSON.parse(store.sget(cacheKey) || "null"); if (cached && cached.t > Date.now() - 300000) { applyConfig(cached.c); return Promise.resolve(); } } catch (e) {}
    }
    var p = new URLSearchParams(token ? { token: token } : { key: key });
    return fetch(API + "/api/widget/config?" + p).then(function (r) { if (!r.ok) throw new Error("config"); return r.json(); }).then(function (c) {
      applyConfig(c);
      if (!token) store.sset(cacheKey, JSON.stringify({ t: Date.now(), c: c }));
    });
  }

  /* ---------- public API ---------- */
  var queued = (window.AgencyChat && window.AgencyChat.q) || [];
  var api = {
    open: function (opts) { opts = opts || {}; setOpen(true); if (opts.message) setTimeout(function () { say(opts.message); }, 50); },
    close: function () { setOpen(false); },
    identify: function (d) { if (d && typeof d === "object") { identifyData = { name: d.name, phone: d.phone, email: d.email }; messages = messages.filter(function (m) { return m.role !== "contact"; }); if (conversationId && !preview) fetch(API + "/api/widget/conversations", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body({ page: location.pathname, identify: identifyData })) }).catch(function () {}); render(); } },
    on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); return function () { listeners[name] = (listeners[name] || []).filter(function (f) { return f !== fn; }); }; },
    setConfig: function (c) { applyConfig(c); if (messages.length && messages[0].role === "bot" && !messages.some(function (m) { return m.role === "user"; })) messages[0].text = config.welcome; render(); },
    q: [],
  };
  window.AgencyChat = api;
  function flushQueue() { queued.forEach(function (call) { try { var fn = api[call[0]]; if (fn) fn.apply(api, call.slice(1)); } catch (e) {} }); queued = []; }

  if (preview) {
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || typeof d !== "object") return;
      if (d.type === "agencychat:config") { api.setConfig(d.config); if (!open) setOpen(true, { noFocus: true }); }
      if (d.type === "agencychat:open") setOpen(true, { noFocus: true });
      if (d.type === "agencychat:close") setOpen(false);
    });
  }

  function boot() {
    mount();
    loadConfig().then(function () {
      if (!config.enabled && !token && !preview) { hidden = true; render(); return; }
      start();
      flushQueue();
      if (preview) { setOpen(true, { noFocus: true }); try { parent.postMessage({ type: "agencychat:ready" }, "*"); } catch (e) {} }
    }).catch(function () { /* unknown site or offline: stay invisible */ });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
