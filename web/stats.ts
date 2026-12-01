/** Below this many people a day the count is hidden: "3 people today" hurts more than it helps. */
export const STATS_MIN = 20;

/** The line shown under the search box, or null when it should stay hidden. */
export function todayLine(people: number): string | null {
  if (!Number.isFinite(people) || people < STATS_MIN) return null;
  return `${Math.floor(people).toLocaleString('en-US')} developers checked a handle today`;
}

/** Fetch today's count and fill the element; any failure just leaves it hidden. */
export async function showToday(el: HTMLElement, textEl: HTMLElement, f: typeof fetch = fetch): Promise<void> {
  try {
    const res = await f('/api/stats');
    if (!res.ok) return;
    const { people } = (await res.json()) as { people?: unknown };
    const line = todayLine(typeof people === 'number' ? people : Number.NaN);
    if (!line) return;
    textEl.textContent = line;
    el.hidden = false;
  } catch {
    /* stay hidden */
  }
}
