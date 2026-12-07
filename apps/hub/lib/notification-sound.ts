"use client";

// Soft two-note chime for new notifications, synthesized with Web Audio (no
// asset). Only the tab the person is looking at plays it: every tab claims
// "active" in localStorage when it gains focus or becomes visible, and a tab
// chimes only while it's visible and holds the claim. Browsers keep audio
// locked until a gesture, so the context is created on the first pointerdown.

const ACTIVE_KEY = "hub-active-tab";
const tabId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());

let ctx: AudioContext | null = null;

const claim = () => {
  if (document.visibilityState !== "visible") return;
  try {
    localStorage.setItem(ACTIVE_KEY, tabId);
  } catch {
    /* storage blocked: isActiveTab falls back to focus */
  }
};

const unlock = () => {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
};

/** Wires the listeners; returns the cleanup. Call once per tab. */
export function trackActiveTab(): () => void {
  claim();
  window.addEventListener("focus", claim);
  document.addEventListener("visibilitychange", claim);
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
  return () => {
    window.removeEventListener("focus", claim);
    document.removeEventListener("visibilitychange", claim);
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
}

function isActiveTab(): boolean {
  if (document.visibilityState !== "visible") return false;
  try {
    return localStorage.getItem(ACTIVE_KEY) === tabId;
  } catch {
    return document.hasFocus();
  }
}

export function playNotificationChime(): void {
  if (!ctx || ctx.state !== "running" || !isActiveTab()) return;
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  [880, 1318.5].forEach((freq, i) => {
    const osc = ctx!.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(now + i * 0.11);
    osc.stop(now + 0.45);
  });
}
