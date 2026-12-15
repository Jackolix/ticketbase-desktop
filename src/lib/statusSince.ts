import { parseTicketDate } from './ticketDate';
import { statusTone } from './ticketStatus';

/**
 * How long a ticket has been in its current status.
 *
 * The API has no "status changed at" — tickets carry created_at and, when
 * scheduled, ticket_start. So the app keeps its own record: the first time it
 * sees a ticket in a status, it notes when. A status change seen later resets
 * the clock to that moment.
 *
 * The first sighting of a ticket can only guess, and guesses created_at — the
 * oldest the status could be. That overstates the age of a ticket that changed
 * status before the app first saw it, which errs towards looking at it, the
 * right direction for a nudge. The record lives in localStorage and is pruned
 * to the tickets in the last sync.
 */

export interface SinceEntry {
  status: string;
  /** Unix millis. */
  since: number;
  /** True while `since` is the created_at guess rather than an observed change. */
  guessed: boolean;
}

export type SinceRecord = Record<number, SinceEntry>;

const STORAGE_KEY = 'ticketbase.statusSince';

/** Days in a waiting status before the age turns amber. */
export const STALE_DAYS = 5;

/** Only statuses that are waiting on someone get an age: the warning tone. */
export function isWaitingStatus(status: string): boolean {
  return statusTone(status) === 'warning';
}

export function reconcileStatusSince(
  previous: SinceRecord,
  tickets: Array<{ id: number; status: string; created_at: string }>,
  now: number,
): SinceRecord {
  const next: SinceRecord = {};
  for (const ticket of tickets) {
    const known = previous[ticket.id];
    if (known && known.status === ticket.status) {
      next[ticket.id] = known;
    } else if (known) {
      next[ticket.id] = { status: ticket.status, since: now, guessed: false };
    } else {
      const created = parseTicketDate(ticket.created_at)?.getTime();
      next[ticket.id] = {
        status: ticket.status,
        since: created && created <= now ? created : now,
        guessed: true,
      };
    }
  }
  return next;
}

export function loadStatusSince(): SinceRecord {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as SinceRecord;
  } catch {
    return {};
  }
}

export function saveStatusSince(record: SinceRecord) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Quota or private mode: the ages just start over next time.
  }
}

/**
 * Merges new sightings into the stored record and returns it.
 *
 * Merging rather than replacing, because the board shows one tab at a time:
 * pruning to the visible tab would forget every ticket on the others.
 */
export function observeStatuses(
  tickets: Array<{ id: number; status: string; created_at: string }>,
  now = Date.now(),
): SinceRecord {
  const stored = loadStatusSince();
  const updated = { ...stored, ...reconcileStatusSince(stored, tickets, now) };
  saveStatusSince(updated);
  return updated;
}

export function daysSince(since: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - since) / 86_400_000));
}

/** "heute", "1 T.", "12 T." */
export function formatDays(days: number): string {
  return days === 0 ? 'heute' : `${days} T.`;
}
