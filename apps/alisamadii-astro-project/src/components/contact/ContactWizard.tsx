/** @jsxImportSource preact */
// Contact page wizard (island): 1 you → 2 project → 3 send, then a "request received" screen.
// All colors are @theme token classes; only per-piece confetti geometry is passed as CSS variables.
import { Component } from "preact";
import { CONTACT_SERVICES, CONTACT_TYPES, readContactContext } from "../../data/contact";
import { sendForm } from "../../lib/send-form";

type Dir = "inR" | "inL";
type State = {
  step: number; dir: Dir;
  name: string; email: string; phone: string; type: number;
  picked: Record<string, boolean>; msg: string;
  err1: string; err2: string; err3: string; sending: boolean; done: boolean;
};

// Business types and services are shared with every link into /contact (src/data/contact.ts), so a link
// like /contact?type=handyman&need=new,store opens with those already picked.
const TYPES = CONTACT_TYPES.map((t) => t.label);
const SERVICES = CONTACT_SERVICES;
const LABELS = ["You", "Project", "Send"];
const TIMELINE = [
  { mark: "✓", title: "Received", sub: "Your request is in.", delay: "[animation-delay:1.2s]", line: true },
  { mark: "2", title: "Ali reaches out", sub: "To book your free 20-minute call.", delay: "[animation-delay:1.5s]", line: true },
  { mark: "3", title: "You get a written quote", sub: "Usually the same day.", delay: "[animation-delay:1.8s]", line: false },
];

const INITIAL: State = { step: 1, dir: "inR", name: "", email: "", phone: "", type: 0, picked: {}, msg: "", err1: "", err2: "", err3: "", sending: false, done: false };
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const SLIDE: Record<Dir, string> = {
  inR: "animate-[contact-inR_.5s_cubic-bezier(.2,.75,.2,1)_both]",
  inL: "animate-[contact-inL_.5s_cubic-bezier(.2,.75,.2,1)_both]",
};
const RISE = "animate-[contact-rise_.55s_cubic-bezier(.2,.75,.2,1)_both] motion-reduce:animate-[none]";
const MORPH = "[transition:background-color_.25s,color_.25s,border-color_.25s,transform_.25s,box-shadow_.25s]";
const BTN = "inline-flex items-center justify-center gap-2.5 min-h-14 py-0 px-7 rounded-full no-underline text-[16px] cursor-pointer hover:[transform:translateY(-1px)] disabled:opacity-35 disabled:cursor-not-allowed disabled:transform-none";
const BTN_PRIMARY = `${BTN} font-medium border-0 [transition:transform_.2s,opacity_.2s,background-color_.2s] bg-ink text-white`;
const BTN_GHOST = `${BTN} font-medium [transition:transform_.2s,opacity_.2s,background-color_.2s] bg-transparent text-ink border border-ink/16`;
const FIELD = "border-[1.5px] border-ink/14 rounded-[16px] bg-paper text-[17px] font-normal w-full [transition:border-color_.2s,background-color_.2s,box-shadow_.2s] focus:outline-none focus:border-ink focus:bg-white focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-coral)_25%,transparent)]";
const LABEL = `flex flex-col gap-2 text-[14px] font-medium ${RISE}`;
const ERROR = `${RISE} text-[14px] text-rust py-2.5 px-3.5 rounded-[12px] bg-tint-2`;
const EDIT = "bg-transparent border-0 cursor-pointer text-[13px] underline min-h-8";
const ARROW = (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>
);

// Confetti pieces are fixed, so they're computed once. Colors cycle through full token classes.
const CONFETTI_BG = ["bg-coral", "bg-blush", "bg-barber-paper", "bg-barber-gold", "bg-white"];
const CONFETTI = Array.from({ length: 34 }, (_, i) => {
  const a = (i / 34) * Math.PI * 2 + (i % 3) * 0.2;
  const r = 120 + ((i * 37) % 140);
  const x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r * 0.7 - 40);
  return {
    cls: `${CONFETTI_BG[i % 5]} ${i % 3 === 0 ? "rounded-[50%] w-[9px] h-[9px]" : i % 3 === 1 ? "rounded-[2px]" : "rounded-[2px] w-1.5 h-4"}`,
    vars: `--x: calc(-50% + ${x}px); --y: ${y}px; --x2: calc(-50% + ${Math.round(x * 1.25)}px); --y2: ${y + 260}px; --r: ${(i * 47) % 360}deg; --r2: ${((i * 47) % 360) + 300}deg; animation-delay: ${(0.35 + (i % 6) * 0.03).toFixed(2)}s`,
  };
});

export default class ContactWizard extends Component<{}, State> {
  state: State = { ...INITIAL };

  // Pre-fill from the link the visitor came through (pricing picks, a service page, a feature card).
  componentDidMount() {
    const { typeIndex, need, note } = readContactContext(location.search);
    this.setState({
      ...(typeIndex >= 0 ? { type: typeIndex } : {}),
      ...(need.length ? { picked: Object.fromEntries(need.map((k) => [k, true])) } : {}),
      ...(note ? { msg: note } : {}),
    });
  }

  private go = (step: number) => this.setState({ step, dir: step > this.state.step ? "inR" : "inL" });

  private next1 = (e?: Event) => {
    e?.preventDefault();
    const st = this.state;
    if (!st.name.trim()) return this.setState({ err1: "Add your name so we know who we’re talking to." });
    if (!emailOk(st.email)) return this.setState({ err1: "That email doesn’t look quite right." });
    this.setState({ err1: "", step: 2, dir: "inR" });
  };

  private next2 = (e?: Event) => {
    e?.preventDefault();
    if (!SERVICES.some((s) => this.state.picked[s.k])) return this.setState({ err2: "Pick at least one service — or “Not sure yet”." });
    this.setState({ err2: "", step: 3, dir: "inR" });
  };

  private submit = async (e?: Event) => {
    e?.preventDefault();
    if (this.state.sending) return;
    const form = e?.currentTarget as HTMLFormElement | undefined;
    const data = form ? new FormData(form) : null;
    const st = this.state;
    this.setState({ sending: true, err3: "" });
    try {
      await sendForm(
        "Contact",
        {
          name: st.name,
          email: st.email,
          phone: st.phone,
          business: TYPES[st.type],
          services: SERVICES.filter((s) => st.picked[s.k]).map((s) => s.label).join(", "),
          message: st.msg,
          textUpdates: data?.get("smsOk") ? "Yes, OK to text" : "",
        },
        String(data?.get("_hp") ?? ""),
      );
      this.setState({ sending: false, done: true });
    } catch (err) {
      this.setState({ sending: false, err3: (err as Error).message });
    }
  };

  render(_: {}, st: State) {
    const first = st.name.trim().split(/\s+/)[0] || "";
    const pickedList = SERVICES.filter((s) => st.picked[s.k]).map((s) => s.label);
    const typeLabel = TYPES[st.type];
    const contactLine = st.email + (st.phone.trim() ? " · " + st.phone : "");
    const set = (k: "name" | "email" | "phone" | "msg") => (e: Event) => {
      const v = (e.target as HTMLInputElement).value;
      this.setState(k === "name" || k === "email" ? { [k]: v, err1: "" } as Pick<State, "name" | "err1"> : { [k]: v } as Pick<State, "phone">);
    };
    const formCls = `flex-1 py-8 px-[clamp(22px,3vw,36px)] flex flex-col gap-5.5 ${SLIDE[st.dir]} motion-reduce:animate-[none]`;

    return (
      <div class="relative z-1 rounded-[32px] bg-white border border-ink/8 shadow-[0_40px_80px_-60px_color-mix(in_srgb,var(--color-ink)_50%,transparent)] overflow-hidden min-h-150 flex flex-col">
        {/* progress */}
        {!st.done && (
          <div class="pt-6 px-[clamp(22px,3vw,36px)] pb-0 flex flex-col gap-3.5">
            <div class="flex justify-between items-center gap-3">
              <div class="flex gap-1.5 items-center">
                {LABELS.map((label, i) => {
                  const n = i + 1, cur = n === st.step, past = n < st.step;
                  return (
                    <span class={`${MORPH} inline-flex items-center gap-2 h-8 pr-3 pl-1 py-0 rounded-full text-[13px] font-medium ${cur ? "bg-tint text-ink" : past ? "bg-transparent text-ink" : "bg-transparent text-faint"}`}>
                      <span class={`${MORPH} w-6 h-6 rounded-[50%] flex items-center justify-center font-mono text-[11px] ${cur || past ? "bg-ink text-white" : "bg-sand text-faint"}`}>{past ? "✓" : String(n)}</span>{label}
                    </span>
                  );
                })}
              </div>
              <span class="font-mono text-[12px] text-muted">{st.step} / 3</span>
            </div>
            <div class="h-1.5 rounded-[6px] bg-sand overflow-hidden">
              <div class="[transition:width_.6s_cubic-bezier(.2,.75,.2,1)] h-full rounded-[6px] bg-coral" style={`width: ${(st.step / 3) * 100}%`}></div>
            </div>
          </div>
        )}

        {/* STEP 1 */}
        {!st.done && st.step === 1 && (
          <form key="s1" class={formCls} onSubmit={this.next1}>
            <div class={`${RISE} flex flex-col gap-1.5`}>
              <span class="text-[clamp(28px,3vw,38px)] font-semibold tracking-[-0.035em] leading-[1.1]">{first ? "Hi " + first + "!" : "Nice to meet you."}</span>
              <span class="text-[16px] text-muted">{first ? "How can we reach you?" : "First — who are we talking to?"}</span>
            </div>
            <label class={`${LABEL} [animation-delay:.06s]`}>Your name<input class={`${FIELD} min-h-14 py-0 px-4.5`} type="text" required autocomplete="name" placeholder="Jane Smith" value={st.name} onInput={set("name")} /></label>
            <label class={`${LABEL} [animation-delay:.14s]`}>Email<input class={`${FIELD} min-h-14 py-0 px-4.5`} type="email" required autocomplete="email" placeholder="you@business.com" value={st.email} onInput={set("email")} /></label>
            <label class={`${LABEL} [animation-delay:.22s]`}>Phone <span class="font-normal text-muted">(optional — if you’d like a call)</span><input class={`${FIELD} min-h-14 py-0 px-4.5`} type="tel" autocomplete="tel" placeholder="(904) 555-0123" value={st.phone} onInput={set("phone")} /></label>
            <div class="flex-1"></div>
            {st.err1 && <span class={ERROR} role="alert">{st.err1}</span>}
            <div class={`${RISE} [animation-delay:.3s] flex justify-end`}>
              <button class={`${BTN_PRIMARY} ${st.name.trim() && emailOk(st.email) ? "" : "opacity-45"}`} type="button" onClick={this.next1}>Next: your project
                {ARROW}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2 */}
        {!st.done && st.step === 2 && (
          <form key="s2" class={formCls} onSubmit={this.next2}>
            <div class={`${RISE} flex flex-col gap-1.5`}>
              <span class="text-[clamp(28px,3vw,38px)] font-semibold tracking-[-0.035em] leading-[1.1]">What can we build for you{first ? ", " + first : ""}?</span>
              <span class="text-[16px] text-muted">Pick as many as you like.</span>
            </div>
            <fieldset class={`${RISE} [animation-delay:.06s] border-0 m-0 p-0 flex flex-col gap-2.5`}>
              <legend class="text-[13px] font-medium p-0 mb-2.5 text-muted">Your business</legend>
              <div class="flex flex-wrap gap-2">
                {TYPES.map((label, i) => {
                  const on = i === st.type;
                  return (
                    <button class={`${MORPH} min-h-10 py-0 px-3.5 rounded-full cursor-pointer text-[14px] border border-solid ${on ? "bg-ink text-white border-ink" : "bg-white text-ink border-ink/14"}`} type="button" onClick={() => this.setState({ type: i })} aria-pressed={on}>{label}</button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset class={`${RISE} [animation-delay:.14s] border-0 m-0 p-0`}>
              <legend class="text-[13px] font-medium p-0 mb-2.5 text-muted">Services</legend>
              <div class="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2.5">
                {SERVICES.map((s) => {
                  const on = !!st.picked[s.k];
                  return (
                    <button
                      class={`${MORPH} relative text-left p-4 rounded-[20px] cursor-pointer flex flex-col gap-3 min-h-33 hover:[transform:translateY(-3px)] border-[1.5px] border-solid ${on ? "bg-ink text-paper border-ink shadow-[0_16px_30px_-18px_color-mix(in_srgb,var(--color-ink)_60%,transparent)]" : "bg-paper text-ink border-ink/10"}`}
                      type="button"
                      onClick={() => this.setState({ err2: "", picked: { ...st.picked, [s.k]: !on } })}
                      aria-pressed={on}
                    >
                      <span class={`${MORPH} w-10.5 h-10.5 rounded-[12px] flex items-center justify-center ${on ? "bg-coral text-ink" : "bg-white text-ink"}`}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d={s.icon}></path></svg></span>
                      <span class="flex flex-col gap-[3px]">
                        <span class="text-[16px] font-semibold">{s.label}</span>
                        <span class="text-[13px] leading-[1.4] opacity-75">{s.sub}</span>
                      </span>
                      {on && (
                        <span class="animate-[contact-popin_.3s_cubic-bezier(.3,1.4,.5,1)_both] absolute top-3 right-3 w-6.5 h-6.5 rounded-[50%] bg-coral text-ink flex items-center justify-center motion-reduce:animate-[none]"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg></span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div class="flex-1"></div>
            {st.err2 && <span class={ERROR} role="alert">{st.err2}</span>}
            <div class={`${RISE} [animation-delay:.22s] flex justify-between gap-2.5`}>
              <button class={BTN_GHOST} type="button" onClick={() => this.go(st.step - 1)}>← Back</button>
              <button class={`${BTN_PRIMARY} ${pickedList.length ? "" : "opacity-45"}`} type="button" onClick={this.next2}>Next: last step
                {ARROW}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3 */}
        {!st.done && st.step === 3 && (
          <form key="s3" class={formCls} onSubmit={this.submit}>
            <div class={`${RISE} flex flex-col gap-1.5`}>
              <span class="text-[clamp(28px,3vw,38px)] font-semibold tracking-[-0.035em] leading-[1.1]">Anything else we should know?</span>
              <span class="text-[16px] text-muted">Totally optional — your current site, what you sell, your area.</span>
            </div>
            <label class={`${LABEL} [animation-delay:.06s]`}><span class="absolute w-[1px] h-[1px] overflow-hidden [clip:rect(0_0_0_0)]">Message</span><textarea class={`${FIELD} py-3.5 px-4.5 resize-y min-h-30`} rows={4} placeholder="e.g. We have a Wix site and want something faster…" value={st.msg} onInput={set("msg")}></textarea></label>

            <div class={`${RISE} [animation-delay:.14s] p-4.5 rounded-[20px] bg-cream flex flex-col gap-3`}>
              <span class="font-mono text-[11px] tracking-[.06em] text-muted">YOUR REQUEST</span>
              <div class="flex justify-between gap-3 items-start">
                <span class="flex flex-col gap-0.5"><span class="text-[16px] font-semibold">{st.name}</span><span class="text-[14px] text-body">{contactLine}</span></span>
                <button class={EDIT} type="button" onClick={() => this.go(1)}>Edit</button>
              </div>
              <div class="flex justify-between gap-3 items-start pt-3 border-t border-t-ink/8">
                <span class="flex flex-wrap gap-1.5">
                  <span class="py-1.5 px-2.5 rounded-full bg-ink text-white text-[13px]">{typeLabel}</span>
                  {pickedList.map((p) => <span class="py-1.5 px-2.5 rounded-full bg-tint text-[13px]">{p}</span>)}
                </span>
                <button class={EDIT} type="button" onClick={() => this.go(2)}>Edit</button>
              </div>
            </div>

            <label class={`${RISE} [animation-delay:.22s] flex gap-2.5 items-start text-[12px] leading-[1.5] text-muted`}><input class="w-4.5 h-4.5 flex-none mt-[1px] mx-0 mb-0 accent-ink" type="checkbox" name="smsOk" />OK to text me about my request. Msg &amp; data rates may apply. Reply STOP to opt out. <a class="text-ink hover:text-black" href="/privacy">Privacy</a> · <a class="text-ink hover:text-black" href="/terms">Terms</a></label>
            <input class="absolute w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none [clip:rect(0_0_0_0)]" type="text" name="_hp" tabIndex={-1} autocomplete="off" aria-hidden="true" />
            {st.err3 && <span class={ERROR} role="alert">{st.err3}</span>}
            <div class="flex-1"></div>
            <div class={`${RISE} [animation-delay:.3s] flex justify-between gap-2.5`}>
              <button class={BTN_GHOST} type="button" onClick={() => this.go(st.step - 1)}>← Back</button>
              <button class={`${BTN} border-0 [transition:all_.35s_cubic-bezier(.2,.75,.2,1)] bg-coral text-ink font-semibold ${st.sending ? "min-w-[190px] pointer-events-none" : ""}`} type="submit" aria-live="polite">
                {st.sending ? (
                  <><span class="w-4.5 h-4.5 rounded-[50%] border-[2.5px] border-ink/25 border-t-ink animate-[contact-spin_.7s_linear_infinite] motion-reduce:animate-[none]" aria-hidden="true"></span>Sending…</>
                ) : (
                  <>Book my free call
                    {ARROW}
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* DONE */}
        {st.done && (
          <div class="animate-[contact-grow_.6s_cubic-bezier(.2,.75,.2,1)_both] flex-1 relative overflow-hidden py-11 px-[clamp(22px,3vw,40px)] flex flex-col items-center gap-5.5 bg-ink text-paper text-center motion-reduce:animate-[none]" role="status">
            {CONFETTI.map((c) => (
              <span class={`absolute left-[50%] top-37.5 w-2.5 h-3.5 opacity-0 animate-[contact-conf_1.9s_cubic-bezier(.15,.7,.3,1)_forwards] motion-reduce:animate-[none] motion-reduce:hidden ${c.cls}`} style={c.vars} aria-hidden="true"></span>
            ))}
            <span class="animate-[contact-popin_.5s_cubic-bezier(.3,1.4,.5,1)_both] w-26 h-26 rounded-[50%] bg-coral text-ink flex items-center justify-center shadow-[0_0_0_12px_color-mix(in_srgb,var(--color-coral)_15%,transparent)] [animation-delay:.25s] motion-reduce:animate-[none]"><svg aria-hidden="true" width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path class="[stroke-dasharray:40] [stroke-dashoffset:40] animate-[contact-draw_.6s_.25s_ease-out_forwards] [animation-delay:.6s] motion-reduce:animate-[none] motion-reduce:[stroke-dashoffset:0]" d="M5 12.5l4.5 4.5L19 7.5"></path></svg></span>
            <div class={`${RISE} flex flex-col gap-2 [animation-delay:.7s]`}>
              <span class="text-[clamp(34px,3.8vw,50px)] font-semibold tracking-[-0.045em] leading-none">Request received!</span>
              <span class="text-[17px] text-smoke">Thanks, {first || "friend"} — we’ve got your details.</span>
            </div>

            <div class={`${RISE} w-full max-w-[460px] text-left py-4.5 px-5 rounded-[20px] bg-ink-2 flex flex-col gap-2.5 [animation-delay:.85s]`}>
              <span class="font-mono text-[11px] tracking-[.06em] text-stone">WHAT YOU SENT</span>
              <span class="flex flex-wrap gap-1.5">
                <span class="py-1.5 px-2.5 rounded-full bg-paper text-ink text-[13px] font-medium">{typeLabel}</span>
                {pickedList.map((p) => <span class="py-1.5 px-2.5 rounded-full bg-coral/18 text-blush text-[13px]">{p}</span>)}
              </span>
              <span class="text-[14px] text-smoke">{contactLine}</span>
            </div>

            <div class={`${RISE} w-full max-w-[460px] text-left flex flex-col [animation-delay:1s]`}>
              {TIMELINE.map((t) => (
                <div class={`opacity-35 animate-[contact-lit_.5s_ease-out_forwards] flex gap-3.5 motion-reduce:opacity-100 motion-reduce:animate-[none] ${t.delay}`}>
                  <div class="flex flex-col items-center w-7.5 flex-none">
                    <span class={`animate-[contact-dotlit_.4s_ease-out_forwards] w-7.5 h-7.5 rounded-[50%] border-[1.5px] border-paper/30 text-paper flex items-center justify-center font-mono text-[12px] ${t.delay}`}>{t.mark}</span>
                    {t.line && <span class="flex-1 w-0.5 min-h-4.5 bg-paper/15"></span>}
                  </div>
                  <span class="flex flex-col gap-0.5 pt-1 px-0 pb-4"><span class="text-[16px] font-semibold">{t.title}</span><span class="text-[13px] text-stone">{t.sub}</span></span>
                </div>
              ))}
            </div>

            <div class={`${RISE} flex gap-2.5 flex-wrap justify-center [animation-delay:1.9s]`}>
              <a class={`${BTN} font-medium border-0 [transition:transform_.2s,opacity_.2s,background-color_.2s] bg-coral text-ink`} href="/">Back to home</a>
              <button class="min-h-14 py-0 px-5 rounded-full border border-paper/25 bg-transparent text-paper cursor-pointer text-[15px]" type="button" onClick={() => this.setState({ ...INITIAL })}>Send another</button>
            </div>
          </div>
        )}
      </div>
    );
  }
}
