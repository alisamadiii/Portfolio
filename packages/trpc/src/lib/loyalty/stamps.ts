// Pure stamp-card rules, shared by the scanner procedures and the tests.
// A member collects `stamps` up to `required`; a full card is a reward ready
// to redeem (redeeming empties the card). Undo reverts the last stamp or
// redemption within UNDO_WINDOW_MS (the UI offers it for UNDO_UI_MS; the
// server allows longer so a slow tap still lands).

export const STAMP_COOLDOWN_MS = 60_000;
export const UNDO_WINDOW_MS = 30_000;
export const UNDO_UI_MS = 5_000;

export type CardState = { stamps: number; rewardsEarned: number; rewardsRedeemed: number };

export const isFull = (s: CardState, required: number) => s.stamps >= required;

export type StampResult = { ok: true; next: CardState; rewardReady: boolean } | { ok: false; reason: "full" | "cooldown" };

/** One stamp. Refused when the card is already full or the last stamp was moments ago. */
export function addStamp(
  s: CardState,
  required: number,
  lastStampAt: Date | null,
  now: Date = new Date()
): StampResult {
  if (isFull(s, required)) return { ok: false, reason: "full" };
  if (lastStampAt && now.getTime() - lastStampAt.getTime() < STAMP_COOLDOWN_MS) return { ok: false, reason: "cooldown" };
  const stamps = s.stamps + 1;
  const rewardReady = stamps >= required;
  return {
    ok: true,
    next: { ...s, stamps, rewardsEarned: s.rewardsEarned + (rewardReady ? 1 : 0) },
    rewardReady,
  };
}

/** Give the reward: only on a full card; the card starts over. */
export function redeem(s: CardState, required: number): { ok: true; next: CardState } | { ok: false } {
  if (!isFull(s, required)) return { ok: false };
  return { ok: true, next: { ...s, stamps: s.stamps - required, rewardsRedeemed: s.rewardsRedeemed + 1 } };
}

/** Revert a stamp or a redemption. Undoing a stamp that filled the card also takes back the earned reward. */
export function undo(s: CardState, type: "stamp" | "redeem", required: number): CardState {
  if (type === "stamp") {
    const wasFill = s.stamps === required;
    return {
      ...s,
      stamps: Math.max(0, s.stamps - 1),
      rewardsEarned: Math.max(0, s.rewardsEarned - (wasFill ? 1 : 0)),
    };
  }
  return { ...s, stamps: s.stamps + required, rewardsRedeemed: Math.max(0, s.rewardsRedeemed - 1) };
}

export const canUndo = (at: Date, now: Date = new Date()) => now.getTime() - at.getTime() <= UNDO_WINDOW_MS;

/** Publishing a smaller card: members keep their stamps, capped to the new size. */
export const capStamps = (stamps: number, required: number) => Math.min(stamps, required);

/** Members filters: close = 1 or 2 stamps away (N-2 <= stamps < N). */
export const isCloseToReward = (stamps: number, required: number) => stamps >= required - 2 && stamps < required;
