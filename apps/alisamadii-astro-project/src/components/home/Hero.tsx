/** @jsxImportSource preact */
// Home hero (island): pointer-reactive streak canvas (the shared Header floats over it), industry theme switcher
// (auto-rotates every 4.2s until a tab is picked) and the laptop + phone mockups.
import { useEffect, useRef, useState } from "preact/hooks";
import { site } from "../../data/site";

/** Per-industry mockup theme. Every value is a full static utility class. */
type Theme = {
  tab: string; name: string; kind: string;
  bg: string; ink: string; inkBg: string; sub: string; subBorder: string;
  acc: string; btnInk: string; btnInkBg: string; card: string; artBg: string; ring: string;
  head: string; subline: string; cta: string; tag: string; items: string[];
  appTitle: string; appBig: string; appBigSub: string; appRows: { l: string; s: string }[];
};

const THEMES: Theme[] = [
  {
    tab: "Restaurant", name: "Glaze & Co.", kind: "Donuts & coffee",
    bg: "bg-glaze-paper", ink: "text-glaze-ink", inkBg: "bg-glaze-ink", sub: "text-glaze-muted", subBorder: "border-glaze-muted",
    acc: "bg-glaze-pink", btnInk: "text-white", btnInkBg: "bg-white", card: "bg-white", artBg: "bg-glaze-yellow", ring: "border-glaze-pink",
    head: "Fresh donuts,\nevery morning.", subline: "Order ahead and skip the line.", cta: "Order pickup", tag: "Open daily · 6 am",
    items: ["Classic glaze", "Maple bar", "Box of 12"],
    appTitle: "Rewards", appBig: "7 of 10", appBigSub: "stamps to a free dozen",
    appRows: [{ l: "Classic glaze", s: "Reorder" }, { l: "Maple bar", s: "Reorder" }, { l: "Box of 12", s: "Pickup 8:15" }],
  },
  {
    tab: "Handyman", name: "Fixit Pros", kind: "Repairs & remodeling",
    bg: "bg-handy-paper", ink: "text-handy", inkBg: "bg-handy", sub: "text-handy-muted-2", subBorder: "border-handy-muted-2",
    acc: "bg-handy-yellow", btnInk: "text-handy", btnInkBg: "bg-handy", card: "bg-white", artBg: "bg-handy-yellow", ring: "border-handy",
    head: "Repairs done\nright, on time.", subline: "Send a photo, get a quote.", cta: "Get an estimate", tag: "Licensed & insured",
    items: ["Drywall", "Doors", "Fences"],
    appTitle: "Jobs", appBig: "Tue 9:00", appBigSub: "Drywall patch · hallway",
    appRows: [{ l: "Estimate sent", s: "Today" }, { l: "Photos received", s: "3 photos" }, { l: "Job booked", s: "Tuesday" }],
  },
  {
    tab: "Pest control", name: "Palmetto Shield", kind: "Pest control",
    bg: "bg-pest-paper", ink: "text-pest", inkBg: "bg-pest", sub: "text-pest-muted", subBorder: "border-pest-muted",
    acc: "bg-pest", btnInk: "text-pest-lime", btnInkBg: "bg-pest-lime", card: "bg-white", artBg: "bg-pest-lime", ring: "border-pest",
    head: "Bugs gone.\nSame day.", subline: "Roaches, termites, ants and more.", cta: "Call now", tag: "Same-day service",
    items: ["Roaches", "Termites", "Rodents"],
    appTitle: "Service", appBig: "Today", appBigSub: "Quarterly visit · 2–4 pm",
    appRows: [{ l: "Inside treatment", s: "Done" }, { l: "Yard spray", s: "Today" }, { l: "Next visit", s: "In 3 months" }],
  },
  {
    tab: "Barbershop", name: "Fade Room", kind: "Cuts & shaves",
    bg: "bg-barber-paper", ink: "text-barber", inkBg: "bg-barber", sub: "text-barber-muted", subBorder: "border-barber-muted",
    acc: "bg-barber", btnInk: "text-barber-paper", btnInkBg: "bg-barber-paper", card: "bg-white", artBg: "bg-barber-gold", ring: "border-barber",
    head: "Sharp cuts.\nNo waiting.", subline: "Pick a barber and a time in seconds.", cta: "Book a chair", tag: "Walk-ins welcome",
    items: ["Skin fade", "Beard trim", "Hot towel"],
    appTitle: "Book", appBig: "10:30", appBigSub: "Tomorrow · skin fade",
    appRows: [{ l: "Skin fade", s: "45 min" }, { l: "Beard trim", s: "20 min" }, { l: "Hot towel shave", s: "30 min" }],
  },
];

const MORPH = "[transition:background-color_.6s_ease,color_.6s_ease,border-color_.6s_ease]";
const BTN = "[transition:transform_.2s,background-color_.2s] hover:[transform:translateY(-1px)]";
const LABEL = "absolute inline-flex items-center gap-[.7em] font-mono text-[max(11px,1.5em)] py-[.5em] px-[1.1em] rounded-[99em]";
const STAR = "12 2.5 14.9 8.6 21.5 9.3 16.6 13.8 17.9 20.3 12 17 6.1 20.3 7.4 13.8 2.5 9.3 9.1 8.6";

/* ---------- canvas streaks ---------- */

type Pulse = { x: number; y: number; t0: number };
type Mouse = { x: number; y: number; tx: number; ty: number; f: number; tf: number };
/** Gradient stops as [offset, token, alpha] */
type Stops = [number, string, number][];

const BAND_A: Stops = [[0, "coral", 0], [0.3, "coral", 0.45], [0.65, "art-red-400", 0.9], [1, "art-red-500", 1]];
const BAND_B: Stops = [[0, "art-orange-300", 0], [0.3, "art-orange-400", 0.4], [0.65, "art-orange-400-2", 0.85], [1, "art-red-500-2", 1]];
const CORE: Stops = [[0, "art-orange-100", 0], [0.5, "art-orange-100-2", 0.6], [1, "art-amber-100", 0.95]];

/** Reads a theme color from its CSS variable and returns it as #rrggbbaa (alpha built here, no literals). */
function makePalette(ctx: CanvasRenderingContext2D) {
  const root = getComputedStyle(document.documentElement);
  const cache = new Map<string, string>();
  return (token: string, alpha: number) => {
    let hex = cache.get(token);
    if (!hex) {
      // the canvas normalizes any CSS color to #rrggbb
      ctx.fillStyle = root.getPropertyValue(`--color-${token}`).trim();
      hex = String(ctx.fillStyle);
      cache.set(token, hex);
    }
    return hex + Math.round(alpha * 255).toString(16).padStart(2, "0");
  };
}

function startStreaks(cv: HTMLCanvasElement, mouse: Mouse, pulses: { list: Pulse[]; now: number }) {
  const ctx = cv.getContext("2d");
  const off = document.createElement("canvas");
  const octx = off.getContext("2d");
  if (!ctx || !octx) return () => {};
  const color = makePalette(ctx);
  const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const gradient = (g: CanvasGradient, stops: Stops) => {
    for (const [at, token, a] of stops) g.addColorStop(at, color(token, a));
    return g;
  };
  const S = 0.16;
  // gradients only depend on size: rebuilt on resize, not every frame
  let size = "", g1: CanvasGradient, g2: CanvasGradient, core: CanvasGradient, fade: CanvasGradient;
  let raf = 0, last = 0, settled = false;

  const draw = (t: number) => {
    pulses.now = t;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    const ow = Math.max(2, Math.round(W * S)), oh = Math.max(2, Math.round(H * S));
    if (size !== `${cw}x${ch}`) {
      size = `${cw}x${ch}`;
      cv.width = cw; cv.height = ch; off.width = ow; off.height = oh;
      g1 = gradient(octx.createLinearGradient(W * 0.3, H * 1.05, W * 1.02, -H * 0.05), BAND_A);
      g2 = gradient(octx.createLinearGradient(W * 0.3, H * 1.05, W * 1.02, -H * 0.05), BAND_B);
      core = gradient(ctx.createLinearGradient(W * 0.35, H, W, 0), CORE);
      // left-side fade baked into the canvas (was a CSS mask-image, re-rasterized every frame)
      const ma = (100 * Math.PI) / 180, mx = Math.sin(ma), my = -Math.cos(ma);
      const half = (Math.abs(W * mx) + Math.abs(H * my)) / 2;
      fade = gradient(ctx.createLinearGradient(W / 2 - mx * half, H / 2 - my * half, W / 2 + mx * half, H / 2 + my * half), [[0.22, "black", 0], [0.6, "black", 1]]);
    }

    const m = mouse;
    m.x += (m.tx - m.x) * 0.14; m.y += (m.ty - m.y) * 0.14; m.f += (m.tf - m.f) * 0.06;
    const tw = reduce ? 0 : t;
    pulses.list = pulses.list.filter((p) => t - p.t0 < 1.8);
    const hover = m.f > 0.002, pl = pulses.list;
    // reduced motion: nothing moves on its own, so stop redrawing once the pointer settles
    if (reduce && !hover && !pl.length && m.tf === 0) {
      if (settled) return;
      settled = true;
    } else settled = false;

    // streak direction (rising to the right) and its normal
    const a = (58 * Math.PI) / 180;
    const dx = Math.cos(a), dy = -Math.sin(a), nx = -dy, ny = dx;
    const cx = W * 0.68, cy = H * 0.4;
    const R = Math.hypot(W, H) * 0.62;
    const sp = Math.max(44, Math.min(80, W / 19));
    const N = Math.ceil((R * 2) / sp), seg = 44, sig2 = 2 * 160 * 160;

    const lines: Float32Array[] = [];
    for (let i = 0; i <= N; i++) {
      const o = -R + i * sp;
      const pts = new Float32Array((seg + 1) * 2);
      for (let k = 0; k <= seg; k++) {
        const u = -R + (2 * R * k) / seg;
        const px = cx + nx * o + dx * u, py = cy + ny * o + dy * u;
        let w = Math.sin(u * 0.005 + tw * 0.9 + i * 0.8) * 7 + Math.sin(u * 0.0018 - tw * 0.45 + i * 1.7) * 16;
        if (hover) {
          const ex = px - m.x, ey = py - m.y;
          const dn = ex * nx + ey * ny, d2 = ex * ex + ey * ey;
          w += m.f * 85 * Math.exp(-d2 / sig2) * Math.tanh(dn / 50);
        }
        for (const p of pl) {
          const age = t - p.t0, r = age * 640;
          const qx = px - p.x, qy = py - p.y;
          const dd = Math.sqrt(qx * qx + qy * qy);
          const kk = Math.exp(-((dd - r) * (dd - r)) / (2 * 70 * 70)) * (1 - age / 1.8);
          w += 50 * kk * Math.tanh((qx * nx + qy * ny) / 40);
        }
        pts[k * 2] = px + nx * w; pts[k * 2 + 1] = py + ny * w;
      }
      lines.push(pts);
    }

    // soft colour bands, drawn small then scaled up = cheap blur
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, ow, oh);
    octx.setTransform(S, 0, 0, S, 0, 0);
    if ("filter" in octx) octx.filter = "blur(2px)";
    octx.lineCap = "round"; octx.lineJoin = "round"; octx.lineWidth = sp * 0.62;
    lines.forEach((p, i) => {
      octx.strokeStyle = i % 2 ? g2 : g1;
      octx.beginPath(); octx.moveTo(p[0], p[1]);
      for (let k = 2; k < p.length; k += 2) octx.lineTo(p[k], p[k + 1]);
      octx.stroke();
    });

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, 0, 0, W, H);

    // thin light cores along each band's edge, batched into one path
    ctx.strokeStyle = core;
    ctx.lineWidth = 1.3; ctx.lineJoin = "round";
    const o2 = sp * 0.36;
    ctx.beginPath();
    for (const p of lines) {
      ctx.moveTo(p[0] + nx * o2, p[1] + ny * o2);
      for (let k = 2; k < p.length; k += 2) ctx.lineTo(p[k] + nx * o2, p[k + 1] + ny * o2);
    }
    ctx.stroke();

    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
  };

  // capped at ~60fps (120Hz screens doubled the work), paused off-screen and while the page scrolls:
  // a canvas that stays still lets the compositor scroll without repainting the hero every frame.
  // The animation clock only advances while drawing, so the waves pick up where they stopped.
  let clock = 0, lastScroll = -1e9;
  const onScroll = () => { lastScroll = performance.now(); };
  const loop = (ms: number) => {
    raf = requestAnimationFrame(loop);
    if (ms - last < 12) return;
    const dt = Math.min((ms - last) / 1000, 0.05);
    last = ms;
    if (ms - lastScroll < 150) return;
    clock += dt;
    draw(clock);
  };
  const io = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf);
    if (e.isIntersecting) raf = requestAnimationFrame(loop);
  });
  io.observe(cv);
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => { io.disconnect(); cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll); };
}

/* ---------- Safari / iOS fallback ---------- */

/** WebKit engines (Safari, every iOS browser) upscale the small canvas with plain bilinear filtering and
 *  apply ctx.filter in device pixels, so the streaks come out blocky or smeared there. They get a
 *  CSS-gradient version of the same diagonal bands instead (static stripes, slow drift). */
const isWebKit = () => /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|SamsungBrowser/.test(navigator.userAgent);

function CssStreaks() {
  return (
    <div class="absolute inset-0 overflow-hidden pointer-events-none opacity-30 [mask-image:linear-gradient(100deg,transparent_22%,var(--color-black)_60%)]" aria-hidden="true">
      {/* bands rising to the right (122deg gradient = 58deg stripes), oversized so the drift never shows an edge */}
      <div class="absolute -inset-40 motion-reduce:animate-none animate-[home-drift_36s_linear_infinite] [background-image:repeating-linear-gradient(122deg,transparent_0,transparent_8px,var(--color-art-red-400)_20px,var(--color-art-red-400)_52px,transparent_64px,transparent_88px,var(--color-art-orange-400)_100px,var(--color-art-orange-400)_132px,transparent_144px,transparent_160px),repeating-linear-gradient(122deg,transparent_0,transparent_62px,var(--color-art-amber-100)_62px,var(--color-art-amber-100)_64px,transparent_64px,transparent_80px)]"></div>
      {/* bands fade out toward the bottom-left, like the canvas gradients */}
      <div class="absolute inset-0 [background:linear-gradient(32deg,var(--color-paper)_18%,color-mix(in_srgb,var(--color-paper)_0%,transparent)_72%)]"></div>
    </div>
  );
}

/* ---------- component ---------- */

export default function Hero() {
  const [ti, setTi] = useState(0);
  const [auto, setAuto] = useState(true);
  const [webkit, setWebkit] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mouse = useRef<Mouse>({ x: 0, y: 0, tx: 0, ty: 0, f: 0, tf: 0 });
  const pulses = useRef<{ list: Pulse[]; now: number }>({ list: [], now: 0 });
  const th = THEMES[ti];

  useEffect(() => {
    if (isWebKit()) { setWebkit(true); return; }
    return canvas.current ? startStreaks(canvas.current, mouse.current, pulses.current) : undefined;
  }, []);

  useEffect(() => {
    if (!auto) return;
    const iv = setInterval(() => setTi((t) => (t + 1) % THEMES.length), 4200);
    return () => clearInterval(iv);
  }, [auto]);

  const pos = (e: PointerEvent) => {
    const r = canvas.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const onMove = (e: PointerEvent) => {
    const m = mouse.current;
    const [x, y] = pos(e);
    if (m.f < 0.05) { m.x = x; m.y = y; }
    m.tx = x; m.ty = y; m.tf = 1;
  };
  const onLeave = () => { mouse.current.tf = 0; };
  const onDown = (e: PointerEvent) => {
    const [x, y] = pos(e);
    pulses.current.list.push({ x, y, t0: pulses.current.now });
  };

  return (
    <section class="relative overflow-hidden pb-18" onPointerMove={onMove} onPointerLeave={onLeave} onPointerDown={onDown}>
      {webkit ? <CssStreaks /> : <canvas ref={canvas} class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true"></canvas>}
      <div class="absolute left-0 right-0 bottom-0 h-40 [background:linear-gradient(180deg,color-mix(in_srgb,var(--color-paper)_0%,transparent),var(--color-paper))] pointer-events-none" aria-hidden="true"></div>

      {/* hero body */}
      <div class="relative max-w-[1440px] mx-auto pt-36.5 px-[clamp(20px,4vw,40px)] box-border flex flex-wrap items-center gap-10" id="top">
        <div class="flex-[1_1_460px] min-w-0 flex flex-col gap-7 items-start">
          <a class="inline-flex items-center gap-2.5 pr-4 pl-3 py-2 bg-tint text-ink rounded-full text-[14px] font-medium no-underline" href="/contact">
            <span class="animate-[home-pulse_2s_ease-out_infinite] w-2 h-2 rounded-[50%] bg-coral"></span>
            Jacksonville, FL · serving all of Florida
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>
          </a>
          <h1 class="m-0 text-[clamp(46px,5.6vw,80px)] leading-none font-semibold tracking-[-0.045em]">Custom websites for small businesses.</h1>
          <p class="m-0 max-w-[500px] text-[19px] leading-[1.55] text-body">Hand-coded, fast on every phone, easy to edit, and 100% yours. Built for pest control, handyman, restaurant and barbershop owners in Florida and beyond.</p>
          <div class="flex gap-3 flex-wrap">
            <a class={`${BTN} inline-flex items-center gap-3 min-h-14 px-7 bg-ink text-white rounded-full no-underline text-[16px] font-medium`} href="/contact">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 5 5L14 13l5 2v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"></path></svg>
              Book a free 20-min call
            </a>
            <a class={`${BTN} inline-flex items-center gap-2.5 min-h-14 px-6.5 bg-white/70 text-ink border border-ink/14 rounded-full no-underline text-[16px] font-medium`} href="/work">See our work</a>
          </div>
          <div class="flex items-center gap-5 flex-wrap text-[14px] text-muted pt-1">
            <div class="flex items-center gap-2">
              <div class="flex gap-0.5 text-coral-hot" role="img" aria-label="5 out of 5 stars">
                {[0, 1, 2, 3, 4].map(() => (
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points={STAR}></polygon></svg>
                ))}
              </div>
              <span><strong class="text-ink font-semibold">{site.rating.value}</strong> on {site.rating.source} · {site.rating.count} reviews</span>
            </div>
            <span class="w-px h-4 bg-ink/18"></span>
            <span>Taking new projects</span>
          </div>
        </div>

        {/* device stage */}
        <div class="flex-[1_1_560px] min-w-0 flex flex-col items-center gap-4.5">
          <div class="w-full max-w-[720px] [container-type:inline-size]">
            <div class="relative w-full aspect-[700/560] text-[1cqw]">

              {/* MacBook */}
              <div class="absolute left-[8%] top-[3%] w-[80%] [filter:drop-shadow(0_3em_4em_color-mix(in_srgb,var(--color-shadow-warm)_22%,transparent))]">
                <div class="relative bg-device rounded-t-[1.8em] rounded-b-[.6em] pt-[1.3em] px-[1.3em] pb-[1.6em] shadow-[inset_0_0_0_.14em_var(--color-device-2)]">
                  <div class="absolute top-[.42em] left-[50%] w-[.5em] h-[.5em] ml-[-.25em] rounded-[50%] bg-device-3"></div>
                  <div class={`${MORPH} aspect-[16/10] rounded-[.5em] overflow-hidden flex flex-col ${th.bg} ${th.ink}`}>
                    <div class="flex items-center justify-between py-[1.7em] px-[2.6em]">
                      <span class="text-[1.8em] font-bold tracking-[-0.03em]">{th.name}</span>
                      <span class={`flex gap-[2.2em] text-[1.2em] ${th.sub}`}><span>Menu</span><span>About</span><span>Visit</span></span>
                      <span class={`${MORPH} text-[1.15em] font-semibold py-[.7em] px-[1.5em] rounded-[99em] ${th.acc} ${th.btnInk}`}>{th.cta}</span>
                    </div>
                    <div class="grid grid-cols-[1.1fr_.9fr] gap-[2em] pt-[.6em] px-[2.6em] items-center flex-1">
                      <div class="flex flex-col gap-[1.3em] items-start">
                        <span class={`font-mono text-[1em] tracking-[.08em] uppercase ${th.sub}`}>{th.kind}</span>
                        <span class="text-[4em] leading-none font-[650] tracking-[-0.045em] whitespace-pre-line">{th.head}</span>
                        <span class={`text-[1.3em] ${th.sub}`}>{th.subline}</span>
                        <span class={`${MORPH} text-[1.2em] font-semibold py-[.9em] px-[1.8em] rounded-[99em] ${th.acc} ${th.btnInk}`}>{th.cta}  →</span>
                      </div>
                      <div class={`${MORPH} relative h-[19em] rounded-[1.4em] flex items-center justify-center overflow-hidden ${th.artBg}`}>
                        <div class={`${MORPH} w-[11em] h-[11em] box-border rounded-[50%] border-[3.6em] ${th.ring}`}></div>
                        <span class={`${MORPH} absolute left-[1.2em] bottom-[1.2em] text-[1em] font-semibold py-[.5em] px-[1em] rounded-[99em] ${th.card} ${th.ink}`}>{th.tag}</span>
                      </div>
                    </div>
                    <div class="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-[1.2em] pt-[2em] px-[2.6em] pb-[2.2em]">
                      {th.items.map((item) => (
                        <div class={`${MORPH} flex items-center gap-[1em] p-[1.1em] rounded-[.9em] ${th.card}`}>
                          <span class={`${MORPH} w-[2.6em] h-[2.6em] rounded-[.6em] flex-none ${th.artBg}`}></span>
                          <span class="text-[1.2em] font-semibold">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div class="relative h-[1.5em] mx-[-5%] [background:linear-gradient(180deg,var(--color-device-light),var(--color-device-mid))] rounded-b-[1.4em]">
                  <div class="absolute left-[50%] top-0 w-[16%] ml-[-8%] h-[.55em] bg-device-mid-2 rounded-b-[.8em]"></div>
                </div>
              </div>

              {/* iPhone: mobile website */}
              <div class="absolute left-0 bottom-[1%] w-[21%] [filter:drop-shadow(0_2.4em_3em_color-mix(in_srgb,var(--color-shadow-warm)_28%,transparent))]">
                <div class="relative aspect-[9/19.5] bg-device rounded-[3.2em] p-[.7em] box-border shadow-[inset_0_0_0_.14em_var(--color-device-4)]">
                  <div class="absolute top-[1.5em] left-[50%] w-[30%] ml-[-15%] h-[1.7em] rounded-[1em] bg-black z-2"></div>
                  <div class={`${MORPH} h-full rounded-[2.6em] overflow-hidden flex flex-col gap-[1.2em] pt-[4.2em] px-[1.4em] pb-[1.4em] box-border ${th.bg} ${th.ink}`}>
                    <div class="flex items-center justify-between">
                      <span class="text-[1.35em] font-bold tracking-[-0.03em]">{th.name}</span>
                      <span class="flex flex-col gap-[.35em]"><span class={`w-[1.6em] h-[.18em] ${th.inkBg}`}></span><span class={`w-[1.6em] h-[.18em] ${th.inkBg}`}></span></span>
                    </div>
                    <span class="text-[2.3em] leading-[1.02] font-[650] tracking-[-0.04em] whitespace-pre-line">{th.head}</span>
                    <span class={`text-[1.05em] leading-[1.35] ${th.sub}`}>{th.subline}</span>
                    <span class={`${MORPH} text-center text-[1.1em] font-semibold p-[.9em] rounded-[99em] ${th.acc} ${th.btnInk}`}>{th.cta}</span>
                    <div class={`${MORPH} flex-1 rounded-[1.3em] flex items-center justify-center ${th.artBg}`}>
                      <div class={`${MORPH} w-[8.5em] h-[8.5em] box-border rounded-[50%] border-[2.8em] ${th.ring}`}></div>
                    </div>
                  </div>
                </div>
              </div>

              {/* iPhone: native iOS app */}
              <div class="absolute right-0 bottom-[6%] w-[19%] text-[.8em] [filter:drop-shadow(0_2.4em_3em_color-mix(in_srgb,var(--color-shadow-warm)_28%,transparent))]">
                <div class="relative aspect-[9/19.5] bg-device rounded-[3.6em] p-[.8em] box-border shadow-[inset_0_0_0_.14em_var(--color-device-4)]">
                  <div class="absolute top-[1.7em] left-[50%] w-[30%] ml-[-15%] h-[1.9em] rounded-[1em] bg-black z-2"></div>
                  <div class={`${MORPH} h-full rounded-[2.9em] overflow-hidden flex flex-col gap-[1.4em] pt-[4.8em] px-[1.6em] box-border ${th.bg} ${th.ink}`}>
                    <div class="flex items-end justify-between">
                      <div class="flex flex-col gap-[.2em]">
                        <span class={`text-[.95em] ${th.sub}`}>{th.name}</span>
                        <span class="text-[2.6em] font-bold tracking-[-0.04em] leading-none">{th.appTitle}</span>
                      </div>
                      <span class={`${MORPH} w-[2.8em] h-[2.8em] rounded-[50%] ${th.artBg}`}></span>
                    </div>
                    <div class={`${MORPH} rounded-[1.6em] p-[1.5em] flex flex-col gap-[.5em] ${th.acc} ${th.btnInk}`}>
                      <span class="text-[3em] font-bold tracking-[-0.04em] leading-none">{th.appBig}</span>
                      <span class="text-[1.05em] opacity-85">{th.appBigSub}</span>
                      <span class="h-[.5em] rounded-[1em] bg-white/28 mt-[.5em] overflow-hidden"><span class={`block w-[70%] h-full ${th.btnInkBg}`}></span></span>
                    </div>
                    <div class="flex flex-col gap-[.9em]">
                      {th.appRows.map((row) => (
                        <div class={`${MORPH} flex items-center gap-[1em] p-[.9em] rounded-[1.1em] ${th.card}`}>
                          <span class={`${MORPH} w-[2.6em] h-[2.6em] rounded-[.7em] flex-none ${th.artBg}`}></span>
                          <span class="flex flex-col gap-[.15em] flex-1 min-w-0">
                            <span class="text-[1.1em] font-semibold">{row.l}</span>
                            <span class={`text-[.9em] ${th.sub}`}>{row.s}</span>
                          </span>
                          <span class={`text-[1.2em] ${th.sub}`}>›</span>
                        </div>
                      ))}
                    </div>
                    <div class="flex-1"></div>
                    <div class="flex justify-around items-center pt-[1.3em] pb-[2.2em] border-t-[.1em] border-t-gray-mid/25">
                      <span class={`${MORPH} w-[1.8em] h-[1.8em] rounded-[.5em] ${th.acc}`}></span>
                      <span class={`w-[1.8em] h-[1.8em] rounded-[50%] border-[.2em] box-border ${th.subBorder}`}></span>
                      <span class={`w-[1.8em] h-[1.8em] rounded-[.5em] border-[.2em] box-border ${th.subBorder}`}></span>
                      <span class={`w-[1.8em] h-[1.8em] rounded-[50%] border-[.2em] box-border ${th.subBorder}`}></span>
                    </div>
                  </div>
                </div>
              </div>

              {/* labels */}
              <span class={`${LABEL} left-[11%] top-0 -translate-y-1/2 bg-white shadow-[0_.6em_1.6em_-.6em_color-mix(in_srgb,var(--color-ink)_30%,transparent)]`}><span class="w-[.6em] h-[.6em] rounded-[50%] bg-coral"></span>Website</span>
              <span class={`${LABEL} left-[2%] bottom-[60%] bg-white shadow-[0_.6em_1.6em_-.6em_color-mix(in_srgb,var(--color-ink)_30%,transparent)]`}><span class="w-[.6em] h-[.6em] rounded-[50%] bg-coral"></span>Mobile site</span>
              <span class={`${LABEL} right-0 top-[34%] bg-ink text-white shadow-[0_.6em_1.6em_-.6em_color-mix(in_srgb,var(--color-ink)_40%,transparent)]`}><span class="w-[.6em] h-[.6em] rounded-[50%] bg-coral"></span>iOS app · add-on</span>
            </div>
          </div>

          {/* industry switcher */}
          <div class="inline-flex items-center gap-1 p-[5px] bg-white/85 border border-ink/10 rounded-full shadow-[0_10px_30px_-18px_color-mix(in_srgb,var(--color-ink)_40%,transparent)] flex-wrap justify-center" role="group" aria-label="Preview for an industry">
            <span class="font-mono text-[12px] text-muted pr-2.5 pl-3">Preview for</span>
            {THEMES.map((x, i) => (
              <button
                type="button"
                class={`${MORPH} min-h-11 px-4.5 border-0 rounded-full cursor-pointer text-[14px] font-medium ${i === ti ? "bg-ink text-white" : "bg-transparent text-ink"}`}
                aria-pressed={i === ti}
                onClick={() => { setTi(i); setAuto(false); }}
              >{x.tab}</button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
