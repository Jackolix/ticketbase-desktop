import { describe, expect, it } from 'vitest';

import { rememberedWorkedTickets, rememberWorkedTicket, summarizeWorkedToday } from './workedToday';
import type { TicketHistory } from '@/types/api';

const NOW = new Date(2026, 11, 15, 16, 0);

function entry(over: Partial<TicketHistory>): TicketHistory {
  return {
    id: 1,
    ticket_id: 100,
    technician_id: 17,
    status_id: 13,
    technician_reply: '',
    created_at: '15-12-2026 09:00',
    updated_at: '15-12-2026 09:00',
    service_start: 0,
    service_end: 0,
    total_time: 15,
    user: {} as TicketHistory['user'],
    status_name: 'In Bearbeitung',
    ...over,
  };
}

describe('summarizeWorkedToday', () => {
  it("keeps only the user's entries from today", () => {
    const result = summarizeWorkedToday(
      [
        entry({ id: 1 }),
        entry({ id: 2, technician_id: 18 }),
        entry({ id: 3, created_at: '14-12-2026 09:00' }),
      ],
      17,
      NOW,
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ ticketId: 100, minutes: 15, entries: 1 });
  });

  it('sums per ticket and reports the latest entry', () => {
    const [ticket] = summarizeWorkedToday(
      [
        entry({ id: 1, created_at: '15-12-2026 11:30', total_time: 30, status_name: 'Prüfen', technician_reply: 'fertig' }),
        entry({ id: 2, created_at: '15-12-2026 08:00', total_time: 15, status_name: 'In Bearbeitung' }),
      ],
      17,
      NOW,
    );
    expect(ticket.minutes).toBe(45);
    expect(ticket.entries).toBe(2);
    expect(ticket.lastAt.getHours()).toBe(11);
    expect(ticket.lastStatus).toBe('Prüfen');
    expect(ticket.lastText).toBe('fertig');
  });

  it('orders tickets by latest work and ignores duplicate entries', () => {
    const result = summarizeWorkedToday(
      [
        entry({ id: 1, ticket_id: 1, created_at: '15-12-2026 08:00' }),
        entry({ id: 2, ticket_id: 2, created_at: '15-12-2026 12:00' }),
        entry({ id: 2, ticket_id: 2, created_at: '15-12-2026 12:00' }),
      ],
      17,
      NOW,
    );
    expect(result.map((t) => t.ticketId)).toEqual([2, 1]);
    expect(result[0].minutes).toBe(15);
  });
});

describe('remembered tickets', () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  }

  it('remembers each ticket once per day', () => {
    const storage = memoryStorage();
    rememberWorkedTicket(5, NOW, storage);
    rememberWorkedTicket(5, NOW, storage);
    rememberWorkedTicket(6, NOW, storage);
    expect(rememberedWorkedTickets(NOW, storage)).toEqual([5, 6]);
  });

  it('forgets yesterday', () => {
    const storage = memoryStorage();
    rememberWorkedTicket(5, new Date(2026, 11, 14, 18, 0), storage);
    expect(rememberedWorkedTickets(NOW, storage)).toEqual([]);
    rememberWorkedTicket(7, NOW, storage);
    expect(rememberedWorkedTickets(NOW, storage)).toEqual([7]);
  });
});
