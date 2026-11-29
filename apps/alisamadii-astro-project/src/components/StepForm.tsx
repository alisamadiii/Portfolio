/** @jsxImportSource preact */
// 3-step request form (island). Used on Showcase, the showcase preview and the industry pages.
// Colors come in as @theme token names (e.g. "handy-yellow", or "coral/25" for 25% alpha)
// and are applied through CSS variables, so each page can theme the form.
import { Component } from "preact";
import { sendForm } from "../lib/send-form";

type Field = { key: string; label: string; type?: string; required?: boolean; optional?: boolean; auto?: string; placeholder?: string; help?: string; area?: boolean; recap?: boolean };
type Step = {
  label: string; title: string; titleNamed?: string; sub?: string; next?: string;
  fields?: Field[];
  chips?: { label: string; options: string[] };
  cards?: { label: string; min?: number; minMsg?: string; options: { label: string; sub: string; icon: string }[] };
};
export type StepFormConfig = {
  /** Name of the form in Ali's inbox, e.g. "Handyman quote" (src/lib/send-form.ts) */
  name?: string;
  colors?: Partial<{ ink: string; accent: string; accentInk: string; paper: string; tint: string; ring: string; confetti: string[] }>;
  steps: Step[];
  done?: { title?: string; text?: string; steps?: [string, string][] };
};
type Props = { config: StepFormConfig };
type State = { step: number; dir: "in" | "back"; vals: Record<string, string>; chip: Record<number, number | null>; cards: Record<number, Record<string, boolean>>; err: string; sending: boolean; done: boolean };

/** "coral" -> var(--color-coral); "coral/25" -> 25% alpha */
const cssColor = (t: string) => {
  const [name, a] = t.split("/");
  return a ? `color-mix(in srgb, var(--color-${name}) ${a}%, transparent)` : `var(--color-${name})`;
};
const DEFAULT_COLORS = { ink: "ink", accent: "coral", accentInk: "ink", paper: "paper", tint: "tint", ring: "coral/25", confetti: ["coral", "blush", "barber-paper", "barber-gold", "white"] };
// Field keys the send relay reads by name (src/lib/send-form.ts → api /api/agency/send).
const API_KEYS: Record<string, string> = { name: "name", email: "email", phone: "phone", biz: "business", business: "business", company: "business", msg: "message", message: "message" };
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v || "").trim());
const SLIDE = { in: "animate-[stepform-sfR_.5s_cubic-bezier(.2,.75,.2,1)_both]", back: "animate-[stepform-sfL_.5s_cubic-bezier(.2,.75,.2,1)_both]" };
const RISE = "animate-[stepform-sfRise_.5s_cubic-bezier(.2,.75,.2,1)_both] motion-reduce:animate-none";
const MORPH = "[transition:background-color_.25s,color_.25s,border-color_.25s,transform_.25s,box-shadow_.25s]";

// Confetti pieces are fixed, so they're computed once.
const CONFETTI = Array.from({ length: 30 }, (_, i) => {
  const a = (i / 30) * Math.PI * 2 + (i % 3) * 0.2, r = 110 + ((i * 37) % 130);
  const x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r * 0.7 - 40);
  return {
    shape: i % 3 === 0 ? "rounded-[50%] w-[9px] h-[9px]" : i % 3 === 1 ? "rounded-[2px]" : "rounded-[2px] w-1.5 h-4",
    vars: `--x: calc(-50% + ${x}px); --y: ${y}px; --x2: calc(-50% + ${Math.round(x * 1.25)}px); --y2: ${y + 240}px; --r: ${(i * 47) % 360}deg; --r2: ${((i * 47) % 360) + 300}deg; animation-delay: ${(0.35 + (i % 6) * 0.03).toFixed(2)}s`,
  };
});

export default class StepForm extends Component<Props, State> {
  state: State = { step: 0, dir: "in", vals: {}, chip: {}, cards: {}, err: "", sending: false, done: false };


  private picked(i: number) {
    const c = this.state.cards[i] || {};
    return Object.keys(c).filter((k) => c[k]);
  }

  private validate(S: Step) {
    const { vals, step } = this.state;
    for (const f of S.fields || []) {
      const v = (vals[f.key] || "").trim();
      if (f.required && !v) return "Please add " + f.label.toLowerCase() + ".";
      if (f.type === "email" && (f.required || v) && !emailOk(v)) return "That email doesn’t look quite right.";
    }
    if (S.cards?.min && this.picked(step).length < S.cards.min) return S.cards.minMsg || "Pick at least one option.";
    return "";
  }

  render({ config: cfg }: Props, st: State) {
    const C = { ...DEFAULT_COLORS, ...(cfg.colors || {}) };
    const S = cfg.steps[st.step] || cfg.steps[0];
    const vals = st.vals;
    const first = (vals.name || "").trim().split(/\s+/)[0] || "";
    const isLast = st.step === cfg.steps.length - 1;
    const set = (k: string) => (e: Event) => this.setState({ vals: { ...this.state.vals, [k]: (e.target as HTMLInputElement).value }, err: "" });

    const next = (e?: Event) => {
      e?.preventDefault();
      if (st.sending) return;
      const msg = this.validate(S);
      if (msg) return this.setState({ err: msg });
      if (!isLast) return this.setState({ step: st.step + 1, dir: "in", err: "" });
      // Every field under its on-screen label (the api turns keys into the email's labels), except the keys the
      // api reads itself (name/email/phone for reply-to and the subject, business, message), plus each chip /
      // card step's picks under its own label.
      const fields: Record<string, string> = {};
      cfg.steps.forEach((s) => (s.fields || []).forEach((f) => {
        const key = API_KEYS[f.key] ?? f.label.replace(/\?$/, "");
        if (vals[f.key]) fields[key] = vals[f.key];
      }));
      cfg.steps.forEach((s, i) => {
        if (s.chips && st.chip[i] != null) fields[s.chips.label] = s.chips.options[st.chip[i] as number];
        if (s.cards) fields[s.cards.label] = this.picked(i).join(", ");
      });
      const hp = (e?.target as Element | undefined)?.closest("form")?.querySelector<HTMLInputElement>('input[name="_hp"]')?.value ?? "";
      this.setState({ sending: true, err: "" });
      sendForm(cfg.name || "Request", fields, hp)
        .then(() => this.setState({ sending: false, done: true }))
        .catch((err: Error) => this.setState({ sending: false, err: err.message }));
    };

    const recapTags: string[] = [];
    cfg.steps.forEach((s, i) => {
      if (s.chips && st.chip[i] != null) recapTags.push(s.chips.options[st.chip[i] as number]);
      if (s.cards) this.picked(i).forEach((k) => recapTags.push(k));
      (s.fields || []).forEach((f) => { if (f.recap && (vals[f.key] || "").trim()) recapTags.push(vals[f.key].trim()); });
    });
    const timeline = cfg.done?.steps || [["Received", "Your request is in."], ["We reach out", "Usually within a day."], ["You get a written quote", "Before any work starts."]];
    const title = first && S.titleNamed ? S.titleNamed.replace("{first}", first) : S.title;
    const rootVars = `--sf-ink: ${cssColor(C.ink)}; --sf-accent: ${cssColor(C.accent)}; --sf-accent-ink: ${cssColor(C.accentInk)}; --sf-paper: ${cssColor(C.paper)}; --sf-tint: ${cssColor(C.tint)}; --ring: ${cssColor(C.ring)}`;
    const fieldCls = "border-[1.5px] border-black/12 rounded-[14px] text-[16px] font-normal w-full bg-(--sf-paper) [transition:border-color_.2s,box-shadow_.2s,background-color_.2s] focus:outline-none focus:border-current focus:bg-white focus:shadow-[0_0_0_4px_var(--ring)]";

    return (
      <div class="w-full font-sans text-(--sf-ink)" style={rootVars}>
        <div class="rounded-[30px] bg-white border border-black/7 shadow-[0_40px_80px_-60px_color-mix(in_srgb,var(--color-black)_45%,transparent)] overflow-hidden min-h-140 flex flex-col">
          {!st.done && (
            <div class="pt-5.5 px-[clamp(20px,3vw,32px)] flex flex-col gap-3">
              <div class="flex justify-between items-center gap-2.5">
                <div class="flex gap-1.5 items-center flex-wrap">
                  {cfg.steps.map((s, i) => {
                    const cur = i === st.step, past = i < st.step;
                    return (
                      <span class={`${MORPH} inline-flex items-center gap-2 h-7.5 pr-3 pl-1 rounded-full text-[13px] font-medium ${cur ? "bg-(--sf-tint)" : past ? "bg-transparent" : "bg-transparent opacity-55"}`}>
                        <span class={`${MORPH} w-5.5 h-5.5 rounded-[50%] flex items-center justify-center font-mono text-[11px] ${cur || past ? "bg-(--sf-ink) text-white" : "bg-black/6"}`}>{past ? "✓" : String(i + 1)}</span>
                        {s.label}
                      </span>
                    );
                  })}
                </div>
                <span class="font-mono text-[12px] opacity-60">{st.step + 1} / {cfg.steps.length}</span>
              </div>
              <div class="h-1.5 rounded-[6px] bg-black/6 overflow-hidden">
                <div class="[transition:width_.6s_cubic-bezier(.2,.75,.2,1)] h-full rounded-[6px] bg-(--sf-accent)" style={`width: ${((st.step + 1) / cfg.steps.length) * 100}%`}></div>
              </div>
            </div>
          )}

          {!st.done && (
            <form key={st.step} class={`flex-1 py-7 px-[clamp(20px,3vw,32px)] flex flex-col gap-5 ${SLIDE[st.dir]} motion-reduce:animate-none`} onSubmit={next}>
              <div class={`${RISE} flex flex-col gap-1.5`}>
                <span class="text-[clamp(26px,2.6vw,34px)] font-semibold tracking-[-0.035em] leading-[1.1]">{title}</span>
                {S.sub && <span class="text-[15px] opacity-70">{S.sub}</span>}
              </div>

              {S.chips && (
                <fieldset class={`${RISE} [animation-delay:.06s] border-0 m-0 p-0`}>
                  <legend class="text-[13px] font-medium p-0 mb-2.5 opacity-70">{S.chips.label}</legend>
                  <div class="flex flex-wrap gap-2">
                    {S.chips.options.map((label, i) => {
                      const on = st.chip[st.step] === i;
                      return (
                        <button
                          type="button"
                          aria-pressed={on}
                          class={`${MORPH} min-h-10.5 px-[15px] rounded-full cursor-pointer text-[14px] border border-solid ${on ? "bg-(--sf-ink) text-white border-(--sf-ink)" : "bg-white text-(--sf-ink) border-black/14"}`}
                          onClick={() => this.setState({ chip: { ...st.chip, [st.step]: on ? null : i } })}
                        >{label}</button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {S.cards && (
                <fieldset class={`${RISE} [animation-delay:.14s] border-0 m-0 p-0`}>
                  <legend class="text-[13px] font-medium p-0 mb-2.5 opacity-70">{S.cards.label}</legend>
                  <div class="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
                    {S.cards.options.map((o) => {
                      const sel = !!(st.cards[st.step] || {})[o.label];
                      return (
                        <button
                          type="button"
                          aria-pressed={sel}
                          class={`${MORPH} relative text-left p-3.5 rounded-[18px] cursor-pointer flex flex-col gap-2.5 min-h-29.5 hover:[transform:translateY(-3px)] border-[1.5px] border-solid ${sel ? "bg-(--sf-ink) text-white border-(--sf-ink) shadow-[0_16px_30px_-18px_color-mix(in_srgb,var(--color-black)_60%,transparent)]" : "bg-(--sf-paper) text-(--sf-ink) border-black/9"}`}
                          onClick={() => this.setState({ err: "", cards: { ...st.cards, [st.step]: { ...(st.cards[st.step] || {}), [o.label]: !sel } } })}
                        >
                          <span class={`${MORPH} w-9.5 h-9.5 rounded-[11px] flex items-center justify-center ${sel ? "bg-(--sf-accent) text-(--sf-accent-ink)" : "bg-white text-(--sf-ink)"}`}>
                            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d={o.icon}></path></svg>
                          </span>
                          <span class="flex flex-col gap-0.5"><span class="text-[15px] font-semibold">{o.label}</span><span class="text-[12px] leading-[1.4] opacity-70">{o.sub}</span></span>
                          {sel && (
                            <span class="animate-[stepform-sfPop_.3s_cubic-bezier(.3,1.4,.5,1)_both] motion-reduce:animate-none absolute top-2.5 right-2.5 w-6 h-6 rounded-[50%] flex items-center justify-center bg-(--sf-accent) text-(--sf-accent-ink)">
                              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {(S.fields || []).map((f) => (
                <label class={`flex flex-col gap-2 text-[14px] font-medium ${RISE} [animation-delay:.14s]`}>
                  <span>{f.label} <span class="font-normal opacity-60">{f.optional ? "(optional)" : ""}</span></span>
                  {f.area ? (
                    <textarea class={`${fieldCls} py-3 px-4 resize-y min-h-26`} rows={3} placeholder={f.placeholder || ""} value={vals[f.key] || ""} onInput={set(f.key)}></textarea>
                  ) : (
                    <input class={`${fieldCls} min-h-13.5 px-4`} type={f.type || "text"} autocomplete={f.auto || "off"} placeholder={f.placeholder || ""} value={vals[f.key] || ""} onInput={set(f.key)} />
                  )}
                  {f.help && <span class="text-[13px] font-normal leading-[1.5] py-2.5 px-3 rounded-[12px] bg-(--sf-tint)">{f.help}</span>}
                </label>
              ))}

              {isLast && <input class="absolute w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none [clip:rect(0_0_0_0)]" type="text" name="_hp" tabIndex={-1} autocomplete="off" aria-hidden="true" />}
              {isLast && (
                <div class={`${RISE} [animation-delay:.22s] p-4 rounded-[18px] flex flex-col gap-2.5 bg-(--sf-paper)`}>
                  <div class="flex justify-between items-center gap-2.5">
                    <span class="font-mono text-[11px] tracking-[.06em] opacity-60">YOUR REQUEST</span>
                    <button class="[background:none] border-0 cursor-pointer text-[13px] underline min-h-8" type="button" onClick={() => this.setState({ step: 0, dir: "back", err: "" })}>Edit</button>
                  </div>
                  <span class="flex flex-col gap-0.5"><span class="text-[16px] font-semibold">{vals.name || ""}</span><span class="text-[14px] opacity-75">{[vals.email, vals.phone].filter((x) => x && x.trim()).join(" · ")}</span></span>
                  <span class="flex flex-wrap gap-1.5">
                    {recapTags.map((p) => <span class="py-1.5 px-2.5 rounded-full text-[13px] bg-(--sf-tint)">{p}</span>)}
                  </span>
                </div>
              )}

              {st.err && <span class={`${RISE} text-[14px] text-rust py-2.5 px-3.5 rounded-[12px] bg-tint-2`} role="alert">{st.err}</span>}
              <div class="flex-1"></div>
              <div class={`${RISE} [animation-delay:.3s] flex justify-between gap-2.5`}>
                {st.step > 0 && (
                  <button class="inline-flex items-center justify-center gap-2.5 min-h-13.5 px-6 rounded-full text-[16px] font-medium cursor-pointer [transition:transform_.2s,opacity_.2s] bg-transparent border border-black/16 hover:[transform:translateY(-1px)]" type="button" onClick={() => this.setState({ step: st.step - 1, dir: "back", err: "" })}>← Back</button>
                )}
                <span></span>
                <button
                  class={`inline-flex items-center justify-center gap-2.5 min-h-13.5 px-6 rounded-full text-[16px] font-medium border-0 cursor-pointer [transition:transform_.2s,opacity_.2s] hover:[transform:translateY(-1px)] ${isLast ? "bg-(--sf-accent) text-(--sf-accent-ink) font-semibold" : "bg-(--sf-ink) text-white"}`}
                  type="button"
                  onClick={next}
                  aria-live="polite"
                >
                  {st.sending ? (
                    <>
                      <span class="w-4.5 h-4.5 rounded-[50%] border-[2.5px] border-gray-mid/35 border-t-current animate-[stepform-sfSpin_.7s_linear_infinite] motion-reduce:animate-none" aria-hidden="true"></span>Sending…
                    </>
                  ) : (
                    <>{S.next || (isLast ? "Send" : "Next")} →</>
                  )}
                </button>
              </div>
            </form>
          )}

          {st.done && (
            <div class="animate-[stepform-sfGrow_.6s_cubic-bezier(.2,.75,.2,1)_both] motion-reduce:animate-none flex-1 relative overflow-hidden py-10 px-[clamp(20px,3vw,36px)] flex flex-col items-center justify-center gap-5 text-white text-center bg-(--sf-ink)" role="status">
              {CONFETTI.map((k, i) => (
                <span class={`absolute left-[50%] top-32.5 w-2.5 h-3.5 opacity-0 animate-[stepform-sfConf_1.9s_cubic-bezier(.15,.7,.3,1)_forwards] motion-reduce:hidden ${k.shape}`} style={`${k.vars}; background: ${cssColor(C.confetti[i % C.confetti.length])}`} aria-hidden="true"></span>
              ))}
              <span class="animate-[stepform-sfPop_.5s_cubic-bezier(.3,1.4,.5,1)_both] [animation-delay:.25s] motion-reduce:animate-none w-24 h-24 rounded-[50%] flex items-center justify-center bg-(--sf-accent) text-(--sf-accent-ink)">
                <svg aria-hidden="true" width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path class="[stroke-dasharray:40] [stroke-dashoffset:40] animate-[stepform-sfDraw_.6s_ease-out_forwards] [animation-delay:.6s] motion-reduce:animate-none motion-reduce:[stroke-dashoffset:0]" d="M5 12.5l4.5 4.5L19 7.5"></path></svg>
              </span>
              <span class={`${RISE} flex flex-col gap-2 [animation-delay:.7s]`}>
                <span class="text-[clamp(30px,3.2vw,42px)] font-semibold tracking-[-0.04em] leading-none">{cfg.done?.title || "Request received!"}</span>
                <span class="text-[16px] opacity-75">{(cfg.done?.text || "").replace("{first}", first || "there")}</span>
              </span>
              <div class={`${RISE} w-full max-w-[400px] text-left flex flex-col [animation-delay:.9s]`}>
                {timeline.map((t, i) => (
                  <div class="opacity-35 animate-[stepform-sfLit_.5s_ease-out_forwards] motion-reduce:opacity-100 motion-reduce:animate-none flex gap-3" style={`animation-delay: ${(1.1 + i * 0.3).toFixed(1)}s`}>
                    <span class={`w-7 h-7 rounded-[50%] flex-none flex items-center justify-center font-mono text-[12px] ${i === 0 ? "bg-(--sf-accent) text-(--sf-accent-ink)" : "border-[1.5px] border-solid border-white/30"}`}>{i === 0 ? "✓" : String(i + 1)}</span>
                    <span class="flex flex-col gap-[1px] pt-[3px] pb-3.5"><span class="text-[15px] font-semibold">{t[0]}</span><span class="text-[13px] opacity-65">{t[1]}</span></span>
                  </div>
                ))}
              </div>
              <button class={`${RISE} [animation-delay:1.7s] min-h-11 px-4.5 rounded-full border border-white/25 bg-transparent text-white cursor-pointer text-[14px]`} type="button" onClick={() => this.setState({ step: 0, dir: "in", vals: {}, chip: {}, cards: {}, err: "", sending: false, done: false })}>Send another</button>
            </div>
          )}
        </div>
      </div>
    );
  }
}
