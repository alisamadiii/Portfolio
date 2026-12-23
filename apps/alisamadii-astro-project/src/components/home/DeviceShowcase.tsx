/** @jsxImportSource preact */
// Device showcase (island, Home "Real work"): a client switcher (auto-rotates every 5s until a tab is
// picked) and the laptop + phone showing real client sites. Not rendered anywhere for now (hidden 2026-12-23).
import { useEffect, useState } from "preact/hooks";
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
const LABEL = "absolute inline-flex items-center gap-[.7em] font-mono text-[max(11px,1.5em)] py-[.5em] px-[1.1em] rounded-[99em]";
const FADE = "absolute inset-0 w-full h-full object-cover object-top [transition:opacity_.6s_ease]";

export default function DeviceShowcase() {
  const [ci, setCi] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto) return;
    const iv = setInterval(() => setCi((c) => (c + 1) % CLIENTS.length), 5000);
    return () => clearInterval(iv);
  }, [auto]);

  return (
    <div class="flex flex-col items-center gap-4.5">
      <div class="w-full max-w-[860px] [container-type:inline-size]">
        <div class="relative w-full aspect-[700/560] text-[1cqw]">

          {/* MacBook */}
          <div class="absolute left-[16%] top-[3%] w-[84%] [filter:drop-shadow(0_3em_4em_color-mix(in_srgb,var(--color-shadow-warm)_22%,transparent))]">
            <div class="relative bg-device rounded-t-[1.8em] rounded-b-[.6em] pt-[1.3em] px-[1.3em] pb-[1.6em] shadow-[inset_0_0_0_.14em_var(--color-device-2)]">
              <div class="absolute top-[.42em] left-[50%] w-[.5em] h-[.5em] ml-[-.25em] rounded-[50%] bg-device-3"></div>
              <div class="relative aspect-[16/10] rounded-[.5em] overflow-hidden bg-paper">
                {CLIENTS.map((c, i) => (
                  <img class={`${FADE} ${i === ci ? "opacity-100" : "opacity-0"}`} src={c.desktop.src} width={c.desktop.width} height={c.desktop.height} alt={i === ci ? `${c.tab} website on a laptop (${c.host})` : ""} aria-hidden={i !== ci} loading="lazy" decoding="async" />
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
                  <img class={`${FADE} ${i === ci ? "opacity-100" : "opacity-0"}`} src={c.mobile.src} width={c.mobile.width} height={c.mobile.height} alt={i === ci ? `${c.tab} website on a phone` : ""} aria-hidden={i !== ci} loading="lazy" decoding="async" />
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
  );
}
