import { describe, expect, it } from 'vitest';

import { daysSince, isWaitingStatus, reconcileStatusSince } from './statusSince';

const NOW = new Date(2026, 11, 15, 12, 0).getTime();
const DAY = 86_400_000;

describe('reconcileStatusSince', () => {
  it('guesses created_at the first time a ticket is seen', () => {
    const record = reconcileStatusSince({}, [{ id: 1, status: 'Prüfen', created_at: '09-12-2026 10:00' }], NOW);
    expect(record[1]).toEqual({
      status: 'Prüfen',
      since: new Date(2026, 11, 9, 10, 0).getTime(),
      guessed: true,
    });
  });

  it('keeps the moment while the status stays the same', () => {
    const previous = { 1: { status: 'Prüfen', since: NOW - 3 * DAY, guessed: false } };
    const record = reconcileStatusSince(previous, [{ id: 1, status: 'Prüfen', created_at: '' }], NOW);
    expect(record[1].since).toBe(NOW - 3 * DAY);
  });

  it('restarts the clock when the status changes', () => {
    const previous = { 1: { status: 'Neu', since: NOW - 3 * DAY, guessed: true } };
    const record = reconcileStatusSince(previous, [{ id: 1, status: 'Prüfen', created_at: '' }], NOW);
    expect(record[1]).toEqual({ status: 'Prüfen', since: NOW, guessed: false });
  });

  it('falls back to now when created_at is missing or in the future', () => {
    const record = reconcileStatusSince({}, [{ id: 1, status: 'Prüfen', created_at: '' }], NOW);
    expect(record[1].since).toBe(NOW);
  });
});

describe('isWaitingStatus', () => {
  it('covers the statuses that wait on someone', () => {
    expect(isWaitingStatus('Prüfen')).toBe(true);
    expect(isWaitingStatus('Warten auf Rückmeldung (extern)')).toBe(true);
    expect(isWaitingStatus('In Bearbeitung')).toBe(false);
  });
});

describe('daysSince', () => {
  it('counts whole days', () => {
    expect(daysSince(NOW - 2.5 * DAY, NOW)).toBe(2);
    expect(daysSince(NOW + DAY, NOW)).toBe(0);
  });
});
