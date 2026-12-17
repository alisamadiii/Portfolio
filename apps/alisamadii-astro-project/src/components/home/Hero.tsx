/** @jsxImportSource preact */
// Home hero (island): static streak background (the shared Header floats over it), a client switcher
// (auto-rotates every 5s until a tab is picked) and the laptop + phone showing real client sites.
import { useEffect, useState } from "preact/hooks";
import { site } from "../../data/site";
import bunnysDesktop from "../../assets/hero/bunnys-desktop.webp";
import bunnysMobile from "../../assets/hero/bunnys-mobile.webp";
import jaxDesktop from "../../assets/hero/jax-desktop.webp";
import jaxMobile from "../../assets/hero/jax-mobile.webp";

/** Real client sites: homepage screenshots (desktop 1440x900, iPhone 390x845). */
const CLIENTS = [
  { tab: "Bunny’s Donuts", host: "bunnysdonutshop.com", desktop: bunnysDesktop, mobile: bunnysMobile },
  { tab: "Jax Auto Lab", host: "jaxautorepairlab.com", desktop: jaxDesktop, mobile: jaxMobile },
];

const MORPH = "[transition:background-color_.6s_ease,color_.6s_ease,border-color_.6s_ease]";
const BTN = "[transition:transform_.2s,background-color_.2s] hover:[transform:translateY(-1px)]";
const LABEL = "absolute inline-flex items-center gap-[.7em] font-mono text-[max(11px,1.5em)] py-[.5em] px-[1.1em] rounded-[99em]";
const STAR = "12 2.5 14.9 8.6 21.5 9.3 16.6 13.8 17.9 20.3 12 17 6.1 20.3 7.4 13.8 2.5 9.3 9.1 8.6";
const FADE = "absolute inset-0 w-full h-full object-cover object-top [transition:opacity_.6s_ease]";

/** Diagonal coral bands, plain CSS (no canvas, no animation). */
function Streaks() {
  return (
    <div class="absolute inset-0 overflow-hidden pointer-events-none opacity-30 [mask-image:linear-gradient(100deg,transparent_22%,var(--color-black)_60%)]" aria-hidden="true">
      {/* bands rising to the right (122deg gradient = 58deg stripes) */}
      <div class="absolute inset-0 [background-image:repeating-linear-gradient(122deg,transparent_0,transparent_8px,var(--color-art-red-400)_20px,var(--color-art-red-400)_52px,transparent_64px,transparent_88px,var(--color-art-orange-400)_100px,var(--color-art-orange-400)_132px,transparent_144px,transparent_160px),repeating-linear-gradient(122deg,transparent_0,transparent_62px,var(--color-art-amber-100)_62px,var(--color-art-amber-100)_64px,transparent_64px,transparent_80px)]"></div>
      {/* bands fade out toward the bottom-left */}
      <div class="absolute inset-0 [background:linear-gradient(32deg,var(--color-paper)_18%,color-mix(in_srgb,var(--color-paper)_0%,transparent)_72%)]"></div>
    </div>
  );
}

export default function Hero() {
  const [ci, setCi] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto) return;
    const iv = setInterval(() => setCi((c) => (c + 1) % CLIENTS.length), 5000);
    return () => clearInterval(iv);
  }, [auto]);

  return (
    <section class="relative overflow-hidden pb-18">
      <Streaks />
      <div class="absolute left-0 right-0 bottom-0 h-40 [background:linear-gradient(180deg,color-mix(in_srgb,var(--color-paper)_0%,transparent),var(--color-paper))] pointer-events-none" aria-hidden="true"></div>

      {/* hero body */}
      <div class="relative max-w-[1440px] mx-auto pt-36.5 px-[clamp(20px,4vw,40px)] box-border flex flex-wrap items-center gap-10" id="top">
        <div class="flex-[1_1_460px] min-w-0 flex flex-col gap-7 items-start">
          {/* One H1: the small line says what we are and where, the big line is the headline. */}
          <h1 class="m-0 flex flex-col items-start gap-7">
            <span class="inline-flex items-center gap-2.5 pr-4 pl-3 py-2 bg-tint text-ink rounded-full text-[14px] leading-[1.4] font-medium tracking-normal">
              <span class="animate-[home-pulse_2s_ease-out_infinite] w-2 h-2 rounded-[50%] bg-coral" aria-hidden="true"></span>
              Jacksonville web design agency
            </span>
            <span class="text-[clamp(46px,5.6vw,80px)] leading-none font-semibold tracking-[-0.045em]">Custom websites for small businesses.</span>
          </h1>
          <p class="m-0 max-w-[500px] text-[19px] leading-[1.55] text-body">Hand-coded, fast on every phone, easy to edit, and 100% yours. Built for small businesses in Jacksonville, FL.</p>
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
              <div class="absolute left-[16%] top-[3%] w-[84%] [filter:drop-shadow(0_3em_4em_color-mix(in_srgb,var(--color-shadow-warm)_22%,transparent))]">
                <div class="relative bg-device rounded-t-[1.8em] rounded-b-[.6em] pt-[1.3em] px-[1.3em] pb-[1.6em] shadow-[inset_0_0_0_.14em_var(--color-device-2)]">
                  <div class="absolute top-[.42em] left-[50%] w-[.5em] h-[.5em] ml-[-.25em] rounded-[50%] bg-device-3"></div>
                  <div class="relative aspect-[16/10] rounded-[.5em] overflow-hidden bg-paper">
                    {CLIENTS.map((c, i) => (
                      <img class={`${FADE} ${i === ci ? "opacity-100" : "opacity-0"}`} src={c.desktop.src} width={c.desktop.width} height={c.desktop.height} alt={i === ci ? `${c.tab} website on a laptop (${c.host})` : ""} aria-hidden={i !== ci} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
                    ))}
                  </div>
                </div>
                <div class="relative h-[1.5em] mx-[-5%] [background:linear-gradient(180deg,var(--color-device-light),var(--color-device-mid))] rounded-b-[1.4em]">
                  <div class="absolute left-[50%] top-0 w-[16%] ml-[-8%] h-[.55em] bg-device-mid-2 rounded-b-[.8em]"></div>
                </div>
              </div>

              {/* iPhone: mobile website */}
              <div class="absolute left-0 bottom-[1%] w-[23%] [filter:drop-shadow(0_2.4em_3em_color-mix(in_srgb,var(--color-shadow-warm)_28%,transparent))]">
                <div class="relative aspect-[9/19.5] bg-device rounded-[3.2em] p-[.7em] box-border shadow-[inset_0_0_0_.14em_var(--color-device-4)]">
                  <div class="absolute top-[1.5em] left-[50%] w-[30%] ml-[-15%] h-[1.7em] rounded-[1em] bg-black z-2"></div>
                  <div class="relative h-full rounded-[2.6em] overflow-hidden bg-paper">
                    {CLIENTS.map((c, i) => (
                      <img class={`${FADE} ${i === ci ? "opacity-100" : "opacity-0"}`} src={c.mobile.src} width={c.mobile.width} height={c.mobile.height} alt={i === ci ? `${c.tab} website on a phone` : ""} aria-hidden={i !== ci} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
                    ))}
                  </div>
                </div>
              </div>

              {/* labels */}
              <span class={`${LABEL} left-[19%] top-0 -translate-y-1/2 bg-white shadow-[0_.6em_1.6em_-.6em_color-mix(in_srgb,var(--color-ink)_30%,transparent)]`}><span class="w-[.6em] h-[.6em] rounded-[50%] bg-coral"></span>Website</span>
              <span class={`${LABEL} left-[2%] bottom-[66%] bg-white shadow-[0_.6em_1.6em_-.6em_color-mix(in_srgb,var(--color-ink)_30%,transparent)]`}><span class="w-[.6em] h-[.6em] rounded-[50%] bg-coral"></span>Mobile site</span>
            </div>
          </div>

          {/* client switcher */}
          <div class="inline-flex items-center gap-1 p-[5px] bg-white/85 border border-ink/10 rounded-full shadow-[0_10px_30px_-18px_color-mix(in_srgb,var(--color-ink)_40%,transparent)] flex-wrap justify-center" role="group" aria-label="Show a client website">
            <span class="hidden min-[420px]:inline font-mono text-[12px] text-muted pr-2.5 pl-3">Real clients</span>
            {CLIENTS.map((x, i) => (
              <button
                type="button"
                class={`${MORPH} min-h-11 px-4.5 border-0 rounded-full cursor-pointer text-[14px] font-medium ${i === ci ? "bg-ink text-white" : "bg-transparent text-ink"}`}
                aria-pressed={i === ci}
                onClick={() => { setCi(i); setAuto(false); }}
              >{x.tab}</button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
