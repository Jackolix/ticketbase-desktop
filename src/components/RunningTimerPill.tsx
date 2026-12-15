import { useCallback, useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { toPlayerState, type PlayerState } from '@/lib/playerStatus';
import { onSyncChanged, queryTickets, timerRecord, timerStatus, type Timer } from '@/lib/sync';
import { announceTimer, formatElapsed, onTimerAnnounced } from '@/lib/timerEvents';
import type { Ticket } from '@/types/api';

interface RunningTimerPillProps {
  onOpenTicket: (ticketId: number) => void;
}

interface Active {
  ticket: Pick<Ticket, 'id' | 'summary'>;
  state: Exclude<PlayerState, 'stopped'>;
}

/**
 * The clock that is running, wherever you are in the app.
 *
 * Before this, a running timer was only visible on the Dashboard tile, its
 * board row and the ticket itself — so it was easy to forget, and the backend
 * now refuses a work entry while the clock is still running. The pill sits in
 * the titlebar, shows the ticket and the elapsed time, opens the ticket on a
 * click and can pause or resume in place.
 *
 * Which ticket is active comes from the synced list, overridden by whatever
 * the ticket page announces — the list only catches up on the next sync. The
 * elapsed time comes from the same local record the ticket page uses; when
 * there is none (the clock was started in the web UI) the pill says "läuft"
 * instead of inventing a number.
 */
export function RunningTimerPill({ onOpenTicket }: RunningTimerPillProps) {
  const { user } = useAuth();
  const [active, setActive] = useState<Active | null>(null);
  const [timer, setTimer] = useState<Timer | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isBusy, setIsBusy] = useState(false);
  /** Bumped on every announcement, so the local record is read again. */
  const [version, setVersion] = useState(0);

  const loadFromStore = useCallback(async () => {
    try {
      const mine = await queryTickets({ bucket: 'mine' });
      const withClock = mine.filter((t) => toPlayerState(t.playStatus) !== 'stopped');
      // A running clock wins over a paused one; there is normally only one.
      const pick =
        withClock.find((t) => toPlayerState(t.playStatus) === 'playing') ?? withClock[0];
      setActive(
        pick
          ? {
              ticket: { id: pick.id, summary: pick.summary },
              state: toPlayerState(pick.playStatus) as Active['state'],
            }
          : null,
      );
    } catch (error) {
      console.error('Running timer: failed to read the store', error);
    }
  }, []);

  useEffect(() => {
    void loadFromStore();
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void onSyncChanged(() => void loadFromStore()).then((off) => {
      if (disposed) off();
      else unlisten = off;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [loadFromStore]);

  // The ticket page changed the clock: believe it now rather than at the
  // next sync.
  useEffect(
    () =>
      onTimerAnnounced(({ ticketId, state, source }) => {
        if (source === 'pill') return;
        setVersion((v) => v + 1);
        if (state === 'stopped') {
          setActive((current) => (current?.ticket.id === ticketId ? null : current));
          return;
        }
        setActive((current) => ({
          ticket:
            current?.ticket.id === ticketId ? current.ticket : { id: ticketId, summary: '' },
          state,
        }));
        // The summary is cosmetic; fill it in from the store if we can.
        void queryTickets({ bucket: 'mine' }).then((mine) => {
          const found = mine.find((t) => t.id === ticketId);
          if (found) {
            setActive((current) =>
              current?.ticket.id === ticketId
                ? { ...current, ticket: { id: found.id, summary: found.summary } }
                : current,
            );
          }
        });
      }),
    [],
  );

  const activeId = active?.ticket.id ?? null;
  const activeState = active?.state ?? null;
  useEffect(() => {
    if (activeId === null) {
      setTimer(null);
      return;
    }
    let cancelled = false;
    void timerStatus(activeId)
      .then((t) => {
        if (!cancelled) {
          setTimer(t);
          setNowMs(Date.now());
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeId, activeState, version]);

  // The local record is fresher than the synced list — the list still says
  // "paused" for a clock resumed a minute ago — so it decides when it exists.
  const playing = timer ? timer.running : activeState === 'playing';
  const ticking = playing;
  useEffect(() => {
    if (!ticking) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [ticking]);

  if (!active) return null;

  const elapsedMs = timer
    ? Math.max(0, timer.accumulatedMs) +
      (timer.running && timer.startedAt !== null ? Math.max(0, nowMs - timer.startedAt) : 0)
    : null;

  const toggle = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    const ticketId = active.ticket.id;
    try {
      if (playing) {
        const response = await apiClient.pause(ticketId, user.id, 1);
        if (response.status !== 'success') throw new Error(response.message);
        setTimer(await timerRecord(ticketId, 'pause'));
        setActive({ ...active, state: 'paused' });
        announceTimer({ ticketId, state: 'paused', source: 'pill' });
      } else {
        const response = await apiClient.resume(ticketId, user.id, 2);
        if (response.status !== 'success') throw new Error(response.message);
        setTimer(await timerRecord(ticketId, 'resume'));
        setActive({ ...active, state: 'playing' });
        announceTimer({ ticketId, state: 'playing', source: 'pill' });
      }
      setNowMs(Date.now());
    } catch (error) {
      console.error('Running timer: toggle failed', error);
      toast.error(
        playing
          ? 'Zeiterfassung konnte nicht pausiert werden'
          : 'Zeiterfassung konnte nicht fortgesetzt werden',
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className={[
        'flex h-6 items-center overflow-hidden rounded-full border text-xs',
        playing
          ? 'border-brand-ink/50 bg-brand-soft text-foreground'
          : 'border-tone-warning/40 bg-tone-warning-soft text-foreground',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={() => onOpenTicket(active.ticket.id)}
        title={`Ticket #${active.ticket.id} öffnen${active.ticket.summary ? ` — ${active.ticket.summary}` : ''}`}
        className="flex h-full items-center gap-1.5 pl-2 pr-1.5 hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          {playing && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-60" />
          )}
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${playing ? 'bg-brand' : 'bg-tone-warning'}`}
          />
        </span>
        <span className="font-mono tabular-nums text-muted-foreground">#{active.ticket.id}</span>
        {active.ticket.summary && (
          <span className="hidden max-w-[180px] truncate min-[1600px]:inline">{active.ticket.summary}</span>
        )}
        <span className="font-mono font-medium tabular-nums">
          {elapsedMs !== null ? formatElapsed(elapsedMs) : playing ? 'läuft' : 'pausiert'}
        </span>
      </button>
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={isBusy}
        aria-label={playing ? 'Pausieren' : 'Fortsetzen'}
        title={playing ? 'Pausieren' : 'Fortsetzen'}
        className="flex h-full w-6 items-center justify-center border-l border-inherit hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
      >
        {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
      </button>
    </div>
  );
}
