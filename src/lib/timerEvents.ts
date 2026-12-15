import type { PlayerState } from './playerStatus';

/**
 * In-window announcements of timer changes.
 *
 * The synced ticket list only learns that a clock was started or paused on the
 * next sync, which can be minutes away. The titlebar pill and the timer on the
 * ticket page both change the clock, so each tells the other directly.
 *
 * `source` exists to break the loop: a listener ignores its own kind, so a
 * refresh triggered by an announcement never announces again.
 */
export type TimerSource = 'controls' | 'pill';

export interface TimerAnnouncement {
  ticketId: number;
  state: PlayerState;
  source: TimerSource;
}

const EVENT = 'ticketbase:timer';

export function announceTimer(announcement: TimerAnnouncement) {
  window.dispatchEvent(new CustomEvent<TimerAnnouncement>(EVENT, { detail: announcement }));
}

export function onTimerAnnounced(handler: (announcement: TimerAnnouncement) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<TimerAnnouncement>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

/** 01:02:03, or 02:03 under an hour. */
export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
