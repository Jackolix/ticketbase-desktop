/**
 * Layout for the Today timeline.
 *
 * The API gives an appointment a start (`ticket_start`) and nothing else — no
 * end, no duration. So every appointment is drawn as ASSUMED_MINUTES long, and
 * the view says so. Everything here is in minutes since midnight so it can be
 * tested without dates.
 */

export const ASSUMED_MINUTES = 60;

/** The working day drawn when nothing is booked outside it. */
export const DAY_START = 8 * 60;
export const DAY_END = 17 * 60;

/** Gaps shorter than this are not worth pointing out. */
export const MIN_GAP = 45;

export interface Slot<T> {
  item: T;
  start: number;
  end: number;
  /** Column within its overlap group, from 0. */
  lane: number;
  /** How many columns its overlap group needs. */
  lanes: number;
}

/**
 * Places appointments side by side where they overlap.
 *
 * Greedy: each appointment takes the first column that is free at its start.
 * Every member of an overlapping cluster then gets the cluster's column count,
 * so they share the width evenly.
 */
export function layoutSlots<T>(
  items: Array<{ item: T; start: number }>,
  duration = ASSUMED_MINUTES,
): Array<Slot<T>> {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  const slots: Array<Slot<T>> = [];
  let cluster: Array<Slot<T>> = [];
  let clusterEnd = -Infinity;
  let laneEnds: number[] = [];

  const closeCluster = () => {
    const lanes = Math.max(1, laneEnds.length);
    for (const slot of cluster) slot.lanes = lanes;
    cluster = [];
    laneEnds = [];
  };

  for (const { item, start } of sorted) {
    const end = start + duration;
    if (start >= clusterEnd) closeCluster();

    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }

    const slot: Slot<T> = { item, start, end, lane, lanes: 1 };
    cluster.push(slot);
    slots.push(slot);
    clusterEnd = Math.max(clusterEnd, end);
  }
  closeCluster();

  return slots;
}

/** The span the timeline draws: the working day, widened to fit every slot. */
export function visibleRange(slots: Array<{ start: number; end: number }>): [number, number] {
  let from = DAY_START;
  let to = DAY_END;
  for (const slot of slots) {
    from = Math.min(from, Math.floor(slot.start / 60) * 60);
    to = Math.max(to, Math.ceil(slot.end / 60) * 60);
  }
  return [from, Math.min(to, 24 * 60)];
}

/**
 * Free stretches between `from` and `to` that no slot covers, at least
 * MIN_GAP long. `from` is usually "now", so the past is never offered as free.
 */
export function freeGaps(
  slots: Array<{ start: number; end: number }>,
  from: number,
  to: number,
): Array<{ start: number; end: number }> {
  const busy = [...slots].sort((a, b) => a.start - b.start);
  const gaps: Array<{ start: number; end: number }> = [];
  let cursor = from;

  for (const slot of busy) {
    if (slot.end <= cursor) continue;
    if (slot.start - cursor >= MIN_GAP) gaps.push({ start: cursor, end: Math.min(slot.start, to) });
    cursor = Math.max(cursor, slot.end);
    if (cursor >= to) break;
  }
  if (to - cursor >= MIN_GAP) gaps.push({ start: cursor, end: to });

  return gaps.filter((gap) => gap.end - gap.start >= MIN_GAP);
}

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** "1 Std. 30 Min.", "45 Min.", "2 Std." */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} Min.`;
  return m === 0 ? `${h} Std.` : `${h} Std. ${m} Min.`;
}

/** "08:00" */
export function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
