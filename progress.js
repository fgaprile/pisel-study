// Spaced repetition, kept pure so it can be tested without a browser.
//
// Each question has a mark: { box, due, last }.
//   box  0..5   how well it is known. A missed question goes back to box 0.
//   due  ms     when it should come back.
//   last        "knew" | "almost" | "missed", the most recent self-mark.
// Missed questions come back first (due now), known ones after longer gaps.
export const DAY = 24 * 60 * 60 * 1000;
export const GAPS_DAYS = [0, 1, 3, 7, 21, 60]; // gap after reaching each box
export const LEARNED_BOX = 2; // "knew it" twice running (or once after a lapse and a second time)

export function nextState(prev, result, now) {
  const box = prev?.box ?? 0;
  if (result === "knew") {
    const b = Math.min(box + 1, GAPS_DAYS.length - 1);
    return { box: b, due: now + GAPS_DAYS[b] * DAY, last: "knew" };
  }
  if (result === "almost") {
    const b = Math.max(1, Math.min(box, LEARNED_BOX - 1)); // never counts as learned, comes back tomorrow
    return { box: b, due: now + DAY, last: "almost" };
  }
  if (result === "missed") return { box: 0, due: now, last: "missed" };
  throw new Error(`unknown result: ${result}`);
}

export const isLearned = (mark) => (mark?.box ?? 0) >= LEARNED_BOX;
export const isDue = (mark, now) => !!mark && mark.due <= now;

/** Counts for a list of question ids. */
export function summarize(marks, ids) {
  return {
    learned: ids.filter((id) => isLearned(marks[id])).length,
    seen: ids.filter((id) => marks[id]).length,
    total: ids.length,
  };
}
