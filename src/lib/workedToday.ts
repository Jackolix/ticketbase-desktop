import { parseTicketDate } from '@/lib/ticketDate';
import type { TicketHistory } from '@/types/api';

/**
 * "Heute bearbeitet": the tickets the user booked time on today.
 *
 * The backend has no endpoint for one user's work entries across tickets.
 * `getCorrectWatchHistoriesForPeriod` sounds like it but only returns time
 * corrections, looked up by a single id. What does carry the information is
 * each ticket's own history (`getTicketData`): every entry `saveVerlaufApi`
 * writes has the author in `technician_id`, the booked minutes in
 * `total_time` and a Europe/Berlin `d-m-Y H:i` timestamp in `created_at`.
 *
 * So the Today view asks for the histories of the tickets that could hold
 * today's work and keeps the user's entries from today. Which tickets those are
 * is the weak spot: the sync only delivers open tickets, so one the user closed
 * today drops out of the store. This client therefore remembers every ticket it
 * saved an entry on today (`rememberWorkedTicket`), which covers everything done
 * in this app; entries saved on the web for a ticket that is closed by now
 * cannot be found.
 */

export interface WorkedTicket {
  ticketId: number;
  /** Booked (billed) minutes today, summed over the user's entries. */
  minutes: number;
  entries: number;
  /** Time of the latest entry today. */
  lastAt: Date;
  /** Status the latest entry set. */
  lastStatus: string;
  /** Text of the latest entry, as the backend made it plain. */
  lastText: string;
}

/** Groups the user's entries from `now`'s day by ticket, latest first. */
export function summarizeWorkedToday(
  entries: TicketHistory[],
  userId: number,
  now: Date = new Date(),
): WorkedTicket[] {
  const today = now.toDateString();
  const byTicket = new Map<number, WorkedTicket>();
  const seen = new Set<number>();

  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    if (Number(entry.technician_id) !== userId) continue;
    const at = parseTicketDate(entry.created_at);
    if (!at || at.toDateString() !== today) continue;

    const minutes = Number(entry.total_time) || 0;
    const current = byTicket.get(entry.ticket_id);
    if (!current) {
      byTicket.set(entry.ticket_id, {
        ticketId: entry.ticket_id,
        minutes,
        entries: 1,
        lastAt: at,
        lastStatus: entry.status_name ?? '',
        lastText: entry.technician_reply ?? '',
      });
      continue;
    }
    current.minutes += minutes;
    current.entries += 1;
    if (at >= current.lastAt) {
      current.lastAt = at;
      current.lastStatus = entry.status_name ?? '';
      current.lastText = entry.technician_reply ?? '';
    }
  }

  return [...byTicket.values()].sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
}

const STORAGE_KEY = 'worked-tickets';

interface Remembered {
  /** `Date.toDateString()` of the day the ids belong to. */
  day: string;
  ids: number[];
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

function read(storage: Storage, now: Date): number[] {
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as Remembered | null;
    return value && value.day === now.toDateString() && Array.isArray(value.ids) ? value.ids : [];
  } catch {
    return [];
  }
}

/** Notes that the user saved a work entry on this ticket today. */
export function rememberWorkedTicket(
  ticketId: number,
  now: Date = new Date(),
  storage: Storage = localStorage,
): void {
  const ids = read(storage, now);
  if (ids.includes(ticketId)) return;
  const value: Remembered = { day: now.toDateString(), ids: [...ids, ticketId] };
  storage.setItem(STORAGE_KEY, JSON.stringify(value));
}

/** Tickets this client saved a work entry on today; yesterday's list is ignored. */
export function rememberedWorkedTickets(
  now: Date = new Date(),
  storage: Storage = localStorage,
): number[] {
  return read(storage, now);
}
