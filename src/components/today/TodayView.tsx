import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CheckCheck, Clock, Coffee, ListTodo, Pause, Play, Timer } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { getTicket, onSyncChanged, queryTickets } from '@/lib/sync';
import { WORK_SAVED_EVENT } from '@/lib/workEntry';
import { rememberedWorkedTickets, summarizeWorkedToday, type WorkedTicket } from '@/lib/workedToday';
import { compareTicketDates, parseTicketDate } from '@/lib/ticketDate';
import { isRunning, toPlayerState } from '@/lib/playerStatus';
import { TONE_BADGE, TONE_RAIL, priorityLabel, priorityTone, statusTone } from '@/lib/ticketStatus';
import {
  ASSUMED_MINUTES,
  formatClock,
  formatDuration,
  freeGaps,
  layoutSlots,
  minutesOfDay,
  visibleRange,
} from '@/lib/dayPlan';
import { Ticket, TicketHistory } from '@/types/api';

interface TodayViewProps {
  onTicketSelect: (ticket: Ticket) => void;
}

/** Height of one hour on the timeline. */
const HOUR_PX = 84;

/**
 * Today, as a day you can see the shape of.
 *
 * The earlier version was a list of four rows under three counters, and it
 * repeated the Dashboard's "Heute terminiert" card. This draws the day on an
 * hour axis instead: appointments where they sit, a line for now, and the free
 * stretches between them — which is the question this page exists to answer
 * ("what's next, and do I have time for something else?"). Next to it are your
 * tickets without an appointment, the things that could go in those gaps.
 *
 * The API only knows when an appointment starts, so each one is drawn an hour
 * long and the legend says so.
 *
 * The "Abgeschlossen" counter is gone: it counted closed tickets in your list,
 * and the sync never delivers closed tickets, so it was always 0.
 */
export function TodayView({ onTicketSelect }: TodayViewProps) {
  const [mine, setMine] = useState<Ticket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const nowLine = useRef<HTMLDivElement>(null);

  const loadFromStore = useCallback(async () => {
    try {
      setMine(await queryTickets({ bucket: 'mine' }));
    } catch (error) {
      console.error('Failed to read tickets from the local store:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFromStore();
  }, [loadFromStore]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void onSyncChanged(() => void loadFromStore()).then((off) => {
      if (disposed) off();
      else unlisten = off;
    });

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [loadFromStore]);

  // The now line moves; a minute is as fine as it needs to be.
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const scheduled = useMemo(() => {
    const today = new Date().toDateString();
    return mine
      .filter((t) => parseTicketDate(t.ticket_start)?.toDateString() === today)
      .sort((a, b) => compareTicketDates(a.ticket_start, b.ticket_start));
  }, [mine]);

  const unscheduled = useMemo(() => {
    const today = new Date().toDateString();
    return mine
      .filter((t) => parseTicketDate(t.ticket_start)?.toDateString() !== today)
      .filter((t) => statusTone(t.status) !== 'success')
      .sort((a, b) => (b.index ?? 0) - (a.index ?? 0) || compareTicketDates(a.created_at, b.created_at))
      .slice(0, 8);
  }, [mine]);

  const running = useMemo(
    () => mine.find((t) => toPlayerState(t.playStatus) !== 'stopped') ?? null,
    [mine],
  );

  const { user } = useAuth();
  const worked = useWorkedToday(mine, user?.id, isLoading);
  const bookedTotal = worked.items.reduce((sum, item) => sum + item.minutes, 0);

  const slots = useMemo(
    () =>
      layoutSlots(
        scheduled.map((ticket) => ({
          item: ticket,
          start: minutesOfDay(parseTicketDate(ticket.ticket_start)!),
        })),
      ),
    [scheduled],
  );

  const nowMin = minutesOfDay(now);
  const [from, to] = visibleRange(slots);
  const gaps = freeGaps(slots, Math.max(nowMin, from), to);
  const freeTotal = gaps.reduce((sum, gap) => sum + (gap.end - gap.start), 0);
  const next = slots.find((slot) => slot.start >= nowMin) ?? null;
  const current = slots.find((slot) => slot.start <= nowMin && slot.end > nowMin) ?? null;

  // Bring the present into view when the day runs past the window, but only
  // as far as needed, so the heading stays put on a short day.
  const didScroll = useRef(false);
  useEffect(() => {
    if (isLoading || didScroll.current || !nowLine.current) return;
    didScroll.current = true;
    nowLine.current.scrollIntoView({ block: 'nearest' });
  }, [isLoading]);

  const heading = now.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  if (isLoading) return <TodaySkeleton />;

  const y = (minutes: number) => ((minutes - from) / 60) * HOUR_PX;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <CalendarDays className="h-5 w-5" />
          {heading}
        </h1>
        <p className="text-sm text-muted-foreground">
          {scheduled.length === 0
            ? 'Für heute ist nichts terminiert.'
            : `${scheduled.length} ${scheduled.length === 1 ? 'Termin' : 'Termine'}${
                current ? `, gerade: #${current.item.id}` : ''
              }.`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Nächster Termin"
          value={next ? formatClock(next.start) : '—'}
          detail={
            next
              ? next.start - nowMin <= 0
                ? 'jetzt'
                : `in ${formatDuration(next.start - nowMin)}`
              : 'Keiner mehr heute'
          }
          icon={Clock}
        />
        <Stat
          label={`Frei bis ${formatClock(to)}`}
          value={freeTotal > 0 ? formatDuration(freeTotal) : '—'}
          detail={gaps.length > 0 ? `${gaps.length} ${gaps.length === 1 ? 'Lücke' : 'Lücken'}` : 'Ausgebucht'}
          icon={Coffee}
        />
        <Stat
          label="Läuft"
          value={running ? `#${running.id}` : '—'}
          detail={running ? running.summary : 'Keine Zeiterfassung aktiv'}
          icon={Timer}
          tone={running && isRunning(running.playStatus) ? 'active' : undefined}
          onClick={running ? () => onTicketSelect(running) : undefined}
        />
        <Stat
          label="Heute gebucht"
          value={worked.loading && worked.items.length === 0 ? '…' : bookedTotal > 0 ? formatDuration(bookedTotal) : '—'}
          detail={
            worked.items.length === 0
              ? 'Noch keine Einträge'
              : `${worked.items.length} ${worked.items.length === 1 ? 'Ticket' : 'Tickets'}`
          }
          icon={CheckCheck}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="gap-0 overflow-hidden py-0">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide">Tagesplan</h2>
            <span className="text-[11px] text-muted-foreground">
              Termine als {formatDuration(ASSUMED_MINUTES)} angenommen — die API kennt kein Ende
            </span>
          </div>

          <div className="relative px-3 py-3" style={{ height: y(to) + 24 }}>
            {/* Hour grid */}
            {hours.map((minutes) => (
              <div
                key={minutes}
                className="absolute inset-x-3 flex items-start"
                style={{ top: y(minutes) + 12 }}
              >
                <span className="-mt-2 w-12 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {formatClock(minutes)}
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>
            ))}

            <div className="absolute inset-y-3 left-[4.25rem] right-3">
              {/* Free stretches — the reason to look at this page. */}
              {gaps.map((gap) => (
                <div
                  key={gap.start}
                  className="absolute inset-x-0 flex items-center justify-center rounded-md border border-dashed border-border/80 text-[11px] text-muted-foreground"
                  style={{ top: y(gap.start) + 2, height: y(gap.end) - y(gap.start) - 4 }}
                >
                  frei · {formatDuration(gap.end - gap.start)}
                </div>
              ))}

              {slots.map(({ item: ticket, start, end, lane, lanes }) => {
                const active = toPlayerState(ticket.playStatus) !== 'stopped';
                const past = end <= nowMin && !active;
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => onTicketSelect(ticket)}
                    className={[
                      'absolute flex overflow-hidden rounded-md border bg-card text-left shadow-xs transition-colors',
                      'hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'border-brand-ink/60 ring-1 ring-brand-ink/40' : '',
                      past ? 'opacity-55' : '',
                    ].join(' ')}
                    style={{
                      top: y(start) + 2,
                      height: y(end) - y(start) - 4,
                      left: `calc(${(lane / lanes) * 100}% + ${lane > 0 ? 2 : 0}px)`,
                      width: `calc(${100 / lanes}% - ${lanes > 1 ? 2 : 0}px)`,
                    }}
                  >
                    <span
                      className={`w-[3px] shrink-0 ${TONE_RAIL[priorityTone(ticket.priority, ticket.index)]}`}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 px-2 py-1">
                      <span className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          {formatClock(start)} · {ticket.id}
                        </span>
                        {active &&
                          (isRunning(ticket.playStatus) ? (
                            <Play className="h-3 w-3 fill-brand-ink text-brand-ink" />
                          ) : (
                            <Pause className="h-3 w-3 text-tone-warning" />
                          ))}
                        <Badge
                          variant="outline"
                          className={`${TONE_BADGE[statusTone(ticket.status)]} ml-auto px-1.5 py-0 text-[10px]`}
                        >
                          {ticket.status || '—'}
                        </Badge>
                      </span>
                      <span className="truncate text-sm font-medium">{ticket.summary || '—'}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {[ticket.company?.name, ticket.subject].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Now */}
            {nowMin >= from && nowMin <= to && (
              <div
                ref={nowLine}
                className="pointer-events-none absolute inset-x-3 z-10 flex items-center"
                style={{ top: y(nowMin) + 12 }}
              >
                <span className="-mt-px w-12 shrink-0 font-mono text-[11px] font-semibold tabular-nums text-tone-danger">
                  {formatClock(nowMin)}
                </span>
                <span className="relative h-0.5 flex-1 bg-tone-danger">
                  <span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-tone-danger" />
                </span>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4 lg:sticky lg:top-0">
        <WorkedTodayCard worked={worked} onTicketSelect={onTicketSelect} />

        <Card className="gap-0 overflow-hidden py-0">
          <div className="border-b px-3 py-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
              <ListTodo className="h-3.5 w-3.5 text-muted-foreground" />
              Ohne Termin
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Deine offenen Tickets — Kandidaten für die freie Zeit
            </p>
          </div>
          {unscheduled.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">Nichts offen.</p>
          ) : (
            <ul className="divide-y">
              {unscheduled.map((ticket) => (
                <li key={ticket.id}>
                  <button
                    type="button"
                    onClick={() => onTicketSelect(ticket)}
                    className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-accent/50 focus:bg-accent/50 focus:outline-none"
                  >
                    <span
                      className={`mt-0.5 h-7 w-[3px] shrink-0 rounded-full ${TONE_RAIL[priorityTone(ticket.priority, ticket.index)]}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{ticket.summary || '—'}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        <span className="font-mono tabular-nums">{ticket.id}</span>
                        {' · '}
                        {[ticket.company?.name, priorityLabel(ticket.priority)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        </div>
      </div>
    </div>
  );
}

interface WorkedToday {
  items: Array<WorkedTicket & { ticket: Ticket | null }>;
  loading: boolean;
  failed: boolean;
}

/** Re-reading every history is a request per ticket; the sync ticks faster than that is worth. */
const WORKED_REFRESH_MS = 2 * 60_000;
const WORKED_CONCURRENCY = 4;

/**
 * The user's work entries from today, from each candidate ticket's history.
 * See src/lib/workedToday.ts for why it is assembled this way.
 *
 * Candidates are the user's own tickets plus the ones this client saved an
 * entry on today, which covers tickets that were closed since and left the
 * store. Histories are cached per ticket: a save refetches just that ticket,
 * a sync refetches everything at most every WORKED_REFRESH_MS.
 */
function useWorkedToday(mine: Ticket[], userId: number | undefined, storeLoading: boolean): WorkedToday {
  const histories = useRef(new Map<number, TicketHistory[]>());
  const lastFull = useRef(0);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [items, setItems] = useState<WorkedToday['items']>([]);
  const mineRef = useRef(mine);
  useEffect(() => {
    mineRef.current = mine;
  }, [mine]);

  const fetchHistories = useCallback(async (ids: number[]) => {
    let errors = 0;
    const queue = [...ids];
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          const response = await apiClient.getTicketData(id);
          if (response.status === 'success') histories.current.set(id, response.ticket_data ?? []);
          else errors += 1;
        } catch {
          errors += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: WORKED_CONCURRENCY }, worker));
    setFailed(errors > 0 && errors === ids.length);
    setVersion((v) => v + 1);
  }, []);

  const refreshAll = useCallback(
    async (force: boolean) => {
      if (!force && Date.now() - lastFull.current < WORKED_REFRESH_MS) return;
      lastFull.current = Date.now();
      const ids = new Set([...mineRef.current.map((t) => t.id), ...rememberedWorkedTickets()]);
      // Drop tickets that are no longer candidates (handed over, or a new day).
      for (const id of histories.current.keys()) if (!ids.has(id)) histories.current.delete(id);
      setLoading(true);
      try {
        await fetchHistories([...ids]);
      } finally {
        setLoading(false);
      }
    },
    [fetchHistories],
  );

  // First load, once the store has answered so `mine` is complete.
  useEffect(() => {
    if (storeLoading || userId === undefined) return;
    void refreshAll(true);
  }, [storeLoading, userId, refreshAll]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void onSyncChanged(() => void refreshAll(false)).then((off) => {
      if (disposed) off();
      else unlisten = off;
    });

    // Saved in this window, or (via storage) in a ticket window.
    const onSaved = (event: Event) => {
      const id = (event as CustomEvent<number>).detail;
      if (typeof id === 'number') void fetchHistories([id]);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'worked-tickets') return;
      // New ids, plus the last one: the ticket just saved, whose history is stale either way.
      const ids = rememberedWorkedTickets();
      const stale = ids.filter((id, i) => !histories.current.has(id) || i === ids.length - 1);
      if (stale.length > 0) void fetchHistories(stale);
    };
    window.addEventListener(WORK_SAVED_EVENT, onSaved);
    window.addEventListener('storage', onStorage);

    return () => {
      disposed = true;
      if (unlisten) unlisten();
      window.removeEventListener(WORK_SAVED_EVENT, onSaved);
      window.removeEventListener('storage', onStorage);
    };
  }, [refreshAll, fetchHistories]);

  // Summarise and attach the ticket for display.
  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    const summary = summarizeWorkedToday([...histories.current.values()].flat(), userId);
    void Promise.all(
      summary.map(async (item) => ({
        ...item,
        ticket: mineRef.current.find((t) => t.id === item.ticketId) ?? (await getTicket(item.ticketId).catch(() => null)),
      })),
    ).then((resolved) => {
      if (!cancelled) setItems(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [version, userId]);

  return { items, loading, failed };
}

function WorkedTodayCard({
  worked,
  onTicketSelect,
}: {
  worked: WorkedToday;
  onTicketSelect: (ticket: Ticket) => void;
}) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="border-b px-3 py-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
          <CheckCheck className="h-3.5 w-3.5 text-muted-foreground" />
          Heute bearbeitet
        </h2>
        <p className="text-[11px] text-muted-foreground">Tickets mit deinen Einträgen von heute</p>
      </div>
      {worked.items.length === 0 ? (
        <p className="px-3 py-6 text-center text-xs text-muted-foreground">
          {worked.loading
            ? 'Einträge werden geladen …'
            : worked.failed
              ? 'Die Einträge konnten nicht geladen werden.'
              : 'Heute noch nichts gebucht.'}
        </p>
      ) : (
        <ul className="divide-y">
          {worked.items.map((item) => {
            const ticket = item.ticket;
            return (
              <li key={item.ticketId}>
                <button
                  type="button"
                  disabled={!ticket}
                  onClick={() => ticket && onTicketSelect(ticket)}
                  title={item.lastText || undefined}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-accent/50 focus:bg-accent/50 focus:outline-none disabled:cursor-default"
                >
                  <span
                    className={`mt-0.5 h-7 w-[3px] shrink-0 rounded-full ${TONE_RAIL[statusTone(item.lastStatus)]}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {ticket?.summary || `Ticket ${item.ticketId}`}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      <span className="font-mono tabular-nums">{item.ticketId}</span>
                      {' · '}
                      {[ticket?.company?.name, item.lastStatus].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-xs font-semibold tabular-nums">
                      {item.minutes > 0 ? formatDuration(item.minutes) : '—'}
                    </span>
                    <span className="block font-mono text-[11px] tabular-nums text-muted-foreground">
                      {formatClock(minutesOfDay(item.lastAt))}
                      {item.entries > 1 ? ` · ${item.entries}×` : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Stat({
  label,
  value,
  detail,
  icon: Icon,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Clock;
  tone?: 'active';
  onClick?: () => void;
}) {
  const accent = tone === 'active' ? 'text-brand-ink' : '';
  const body = (
    <CardContent className="flex items-start justify-between gap-2 p-3">
      <div className="min-w-0">
        <p className="truncate text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={`mt-0.5 font-mono text-xl font-semibold leading-none tabular-nums ${accent}`}>
          {value}
        </p>
        <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>
      </div>
      <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${accent || 'text-muted-foreground'}`} />
    </CardContent>
  );

  return (
    <Card className="gap-0 py-0">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="rounded-xl text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {body}
        </button>
      ) : (
        body
      )}
    </Card>
  );
}

function TodaySkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Card key={i} className="animate-pulse">
            <CardContent className="space-y-2 p-3">
              <div className="h-2 w-20 rounded bg-muted" />
              <div className="h-6 w-10 rounded bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="animate-pulse">
        <CardContent className="space-y-2 p-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-8 rounded bg-muted" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
