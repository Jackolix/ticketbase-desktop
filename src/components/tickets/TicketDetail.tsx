import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowLeft,
  Building,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Forward,
  History,
  ListTodo,
  Loader2,
  MessageSquare,
  Paperclip,
  Phone,
  Plus,
  Receipt,
  User,
  UserPlus,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RelatedTickets } from './RelatedTickets';
import { useHotkey } from '@/hooks/useHotkey';
import { Textarea } from '@/components/ui/textarea';
import { FilePreviewModal } from '@/components/ui/FilePreviewModal';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { markNotificationsRead, syncRefresh } from '@/lib/sync';
import { parseTicketDate } from '@/lib/ticketDate';
import { normalizeTicketText, splitQuotedReply } from '@/lib/richText';
import { parseTemplateData } from '@/lib/templateData';
import { isSaveStatusComplete, useSaveStatuses } from '@/lib/saveStatuses';
import { saveWorkEntry, toServerDateTime, WorkEntryError } from '@/lib/workEntry';
import { SaveStatusFields } from './SaveStatusFields';
import { TONE_BADGE, priorityLabel, priorityTone, statusTone } from '@/lib/ticketStatus';
import { WindowManager } from '@/lib/windowManager';
import { Ticket, TicketHistory, TodoItem } from '@/types/api';
import { ForwardTicketDialog } from './ForwardTicketDialog';
import { ScheduleTicketDialog } from './TicketRowMenu';
import { TemplateFields } from './TemplateFields';
import { TicketFormView } from './TicketFormView';
import { readTicketForm, visibleRows } from '@/lib/ticketForm';
import { TicketMessages } from './TicketMessages';
import { TicketPlayerControls } from './TicketPlayerControls';

interface TicketDetailProps {
  ticket: Ticket;
  onBack: () => void;
  /**
   * Opens another ticket — a related one, from the Verwandt tab. Without it
   * those rows are still shown but are not clickable, which is the right
   * behaviour anywhere navigation is not possible.
   */
  onSelectTicket?: (ticket: Ticket) => void;
  /**
   * `embedded` renders inside the main window: a back arrow, and a button to
   * pop the ticket out. `window` renders as its own window: a close button, and
   * no pop-out, since it already is one. `pane` renders beside the ticket
   * list on a wide window: no back arrow (the list is right there), a pop-out
   * and a close button that hides the pane.
   */
  variant?: 'embedded' | 'window' | 'pane';
}

/**
 * Ticket detail.
 *
 * The content of the ticket — its description or its template fields — leads,
 * rather than sitting behind a "Details" tab alongside the history. Everything
 * a technician needs to identify the ticket sits in a sidebar, and the tabs
 * hold only the things they act on: history, tasks and messages.
 */
export function TicketDetail({
  ticket,
  onBack,
  onSelectTicket,
  variant = 'embedded',
}: TicketDetailProps) {
  const { user } = useAuth();

  const [history, setHistory] = useState<TicketHistory[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newTodo, setNewTodo] = useState('');
  const [isAddingTodo, setIsAddingTodo] = useState(false);

  const [entryText, setEntryText] = useState('');
  // Empty until the status list loads; SaveStatusFields then picks its default.
  const [entryStatus, setEntryStatus] = useState('');
  const [entryAppointment, setEntryAppointment] = useState('');
  const [entryMinutes, setEntryMinutes] = useState('');
  const saveStatuses = useSaveStatuses();
  const [isSavingEntry, setIsSavingEntry] = useState(false);

  const [downloading, setDownloading] = useState<Set<string>>(new Set());
  const [previewFile, setPreviewFile] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);
  const [isForwardOpen, setIsForwardOpen] = useState(false);
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  // ticketTerminierenApi books the appointment for the signed-in user and only
  // takes over a free ticket, so it is offered on free tickets and one's own.
  const canSchedule = !!user && (ticket.my_ticket_id === 0 || ticket.my_ticket_id === user.id);
  // Controlled so the customer name in the sidebar can switch to the
  // related-tickets tab.
  const [activeTab, setActiveTab] = useState('history');

  // Escape leaves the ticket: back to the list when embedded, closing the
  // window when this is one. Suppressed while a dialog is open, which has
  // its own Escape, and while typing a work entry.
  useHotkey('escape', onBack);

  // The server-rendered form when the sync has one; template_data otherwise
  // (tickets fetched one at a time, servers before the 2026-11 release).
  const ticketForm = readTicketForm(ticket.form);
  const hasFormRows = ticketForm !== null && visibleRows(ticketForm).rows.length > 0;
  const templateFields = parseTemplateData(ticket.template_data, {
    omitValues: [ticket.description],
  });
  const hasTemplateContent = hasFormRows || templateFields.length > 0;
  const hasDescription = Boolean(ticket.description?.trim());

  /**
   * The form is read once, when the ticket is new to you; after that it is
   * the history you come back for. So a ticket you have opened before shows
   * the form as one summary line, and the history moves up the page.
   */
  const [formCollapsed, setFormCollapsed] = useState(
    () => hasTemplateContent && formSeen().has(ticket.id),
  );
  useEffect(() => {
    markFormSeen(ticket.id);
  }, [ticket.id]);
  const formSummaryText = hasFormRows
    ? formSummary(
        visibleRows(ticketForm).rows
          .filter((row) => row.kind !== 'section')
          .map((row) => ({ values: row.values, files: row.files })),
      )
    : formSummary(
        templateFields
          .filter((field) => !field.isEmpty)
          .map((field) => ({ values: [field.value], files: [] })),
      );

  const fetchHistory = useCallback(async () => {
    try {
      const response = await apiClient.getTicketData(ticket.id);
      if (response.status === 'success' && response.ticket_data) {
        setHistory(response.ticket_data);
        setLoadError(null);
      }
    } catch (error) {
      console.error('Failed to fetch ticket history:', error);
      setLoadError('Der Verlauf konnte nicht geladen werden.');
    } finally {
      setIsLoading(false);
    }
  }, [ticket.id]);

  const fetchTodos = useCallback(async () => {
    try {
      const response = await apiClient.getCheckList(ticket.id);
      if (response.status === 'success' && response.check_list) {
        setTodos(response.check_list);
      }
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
    }
  }, [ticket.id]);

  useEffect(() => {
    setIsLoading(true);
    void fetchHistory();
    void fetchTodos();
  }, [fetchHistory, fetchTodos]);

  // Opening a ticket is reading its notifications, wherever they came from.
  useEffect(() => {
    void markNotificationsRead({ ticketId: ticket.id }).catch(() => {});
  }, [ticket.id]);

  /**
   * Claims an unassigned ticket. Server-side this sets my_ticket_id, moves the
   * ticket to "Zugewiesen" and pushes a notification; it refuses if someone
   * already has a timer running on it.
   */
  const handleClaim = async () => {
    if (!user) return;
    setIsClaiming(true);
    try {
      const response = await apiClient.ticketTerminieren(
        ticket.id,
        user.id,
        new Date().toISOString().slice(0, 10),
      );
      if (response.result === 'success') {
        toast.success(`Ticket #${ticket.id} übernommen`);
        await syncRefresh();
      } else {
        toast.error('Ticket konnte nicht übernommen werden', {
          description: response.message || 'Es ist möglicherweise bereits vergeben.',
        });
      }
    } catch (error) {
      console.error('Failed to claim ticket:', error);
      toast.error('Ticket konnte nicht übernommen werden');
    } finally {
      setIsClaiming(false);
    }
  };

  const handleAddTodo = async () => {
    if (!user || !newTodo.trim()) return;
    setIsAddingTodo(true);
    try {
      const response = await apiClient.newTodo(ticket.id, user.id, newTodo);
      // The backend spells this "sucess"; accept both rather than depend on it.
      if (response.status === 'sucess' || response.status === 'success') {
        if (response.check_list) setTodos(response.check_list);
        setNewTodo('');
      } else {
        toast.error('Aufgabe konnte nicht angelegt werden');
      }
    } catch (error) {
      console.error('Failed to add task:', error);
      toast.error('Aufgabe konnte nicht angelegt werden');
    } finally {
      setIsAddingTodo(false);
    }
  };

  const handleToggleTodo = async (todoId: number, checked: number) => {
    const next = checked ? 0 : 1;
    setTodos((list) => list.map((t) => (t.id === todoId ? { ...t, checked: next } : t)));

    try {
      const response = await apiClient.checkTodo(todoId, next);
      if (response.status !== 'success') throw new Error(response.message);
    } catch (error) {
      console.error('Failed to toggle task:', error);
      setTodos((list) => list.map((t) => (t.id === todoId ? { ...t, checked } : t)));
      toast.error('Aufgabe konnte nicht geändert werden');
    }
  };

  /**
   * A manual entry. The server only saves entries through the timer, so this
   * starts and stops one (or stops the one already running) and books the
   * entered minutes as a correction. Minutes are required: without them the
   * server would round the few seconds of that timer up to a full block.
   */
  const entryMinutesValue = parseInt(entryMinutes, 10) || 0;
  const canSaveEntry =
    entryText.trim() !== '' &&
    entryMinutesValue > 0 &&
    isSaveStatusComplete(saveStatuses, entryStatus, entryAppointment);

  const handleSaveEntry = async () => {
    if (!user || !canSaveEntry) return;
    const status = saveStatuses.find((s) => String(s.id) === entryStatus);
    if (!status) return;

    setIsSavingEntry(true);
    try {
      await saveWorkEntry({
        ticketId: ticket.id,
        userId: user.id,
        text: entryText,
        statusId: status.id,
        minutes: entryMinutesValue,
        ...(status.requires_date && {
          assigneeId: user.id,
          appointment: toServerDateTime(new Date(entryAppointment)),
        }),
      });

      setEntryText('');
      setEntryMinutes('');
      setEntryAppointment('');
      toast.success('Eintrag gespeichert');
      await fetchHistory();
      await syncRefresh();
    } catch (error) {
      console.error('Failed to save history entry:', error);
      toast.error('Eintrag konnte nicht gespeichert werden', {
        description: error instanceof WorkEntryError ? error.message : undefined,
      });
    } finally {
      setIsSavingEntry(false);
    }
  };

  const handleDownload = async (filename: string) => {
    setDownloading((s) => new Set(s).add(filename));
    try {
      const blob = await apiClient.downloadAttachment(ticket.id, filename);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to download attachment:', error);
      toast.error(`"${filename}" konnte nicht geladen werden`);
    } finally {
      setDownloading((s) => {
        const next = new Set(s);
        next.delete(filename);
        return next;
      });
    }
  };

  const openTicketWindow = async () => {
    try {
      await WindowManager.openTicketInNewWindow(ticket);
    } catch (error) {
      console.error('Failed to open ticket in new window:', error);
    }
  };

  const openTodos = todos.filter((t) => !t.checked).length;

  return (
    // A container, so the two-column layout follows the width this detail
    // actually has — full width, a pane beside the list, or its own window —
    // rather than the width of the screen.
    <div className="@container space-y-4">
      {/* Header */}
      <div className="flex items-start gap-3">
        {variant === 'embedded' && (
          <Button
            variant="outline"
            size="icon"
            onClick={onBack}
            aria-label="Zurück"
            className="mt-0.5 h-8 w-8 shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={`${TONE_BADGE[statusTone(ticket.status)]} px-1.5 py-0 text-[10px]`}
            >
              {ticket.status || '—'}
            </Badge>
            <Badge
              variant="outline"
              className={`${TONE_BADGE[priorityTone(ticket.priority, ticket.index)]} px-1.5 py-0 text-[10px]`}
            >
              {priorityLabel(ticket.priority)}
            </Badge>
            {ticket.pool_name && (
              <span className="text-[11px] text-muted-foreground">{ticket.pool_name}</span>
            )}
          </div>
          <h1 className="mt-1 text-lg font-semibold leading-snug">{ticket.summary || '—'}</h1>
          {ticket.subject && (
            <p className="text-sm text-muted-foreground">{ticket.subject}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {ticket.my_ticket_id === 0 && (
            <Button onClick={handleClaim} disabled={isClaiming} size="sm" className="h-8 gap-1.5">
              {isClaiming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              Übernehmen
            </Button>
          )}
          {canSchedule && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsScheduleOpen(true)}
              className="h-8 gap-1.5"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Terminieren
            </Button>
          )}
          {ticket.my_ticket_id !== 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsForwardOpen(true)}
              className="h-8 gap-1.5"
            >
              <Forward className="h-3.5 w-3.5" />
              Weiterleiten
            </Button>
          )}
          {variant !== 'window' && (
            <Button
              variant="outline"
              size="icon"
              onClick={openTicketWindow}
              aria-label="In neuem Fenster öffnen"
              className="h-8 w-8"
            >
              <ExternalLink className="h-4 w-4" />
            </Button>
          )}
          {variant !== 'embedded' && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onBack}
              aria-label={variant === 'pane' ? 'Ticket schließen' : 'Fenster schließen'}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1fr)_280px] @5xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* Main column */}
        <div className="min-w-0 space-y-4">
          {/* The ticket's actual content, not hidden behind a tab. */}
          <Card className="py-0">
            <div className="flex items-center gap-1.5 border-b px-3 py-2">
              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
              <h2 className="text-xs font-semibold uppercase tracking-wide">
                {hasTemplateContent && !hasDescription ? 'Formular' : 'Beschreibung'}
              </h2>
              {hasTemplateContent && (
                <button
                  type="button"
                  onClick={() => setFormCollapsed((collapsed) => !collapsed)}
                  aria-expanded={!formCollapsed}
                  className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {formCollapsed ? 'Formular einblenden' : 'Formular einklappen'}
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${formCollapsed ? '' : 'rotate-180'}`}
                  />
                </button>
              )}
            </div>
            <CardContent className="space-y-4 p-3">
              {hasDescription && (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {normalizeTicketText(ticket.description)}
                </p>
              )}

              {hasTemplateContent && formCollapsed && (
                <button
                  type="button"
                  onClick={() => setFormCollapsed(false)}
                  className={[
                    'flex w-full items-center gap-2 rounded-md text-left text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    hasDescription ? 'border-t pt-3' : '',
                  ].join(' ')}
                >
                  <span className="shrink-0 text-[11px] uppercase tracking-wide">Formular</span>
                  <span className="min-w-0 flex-1 truncate">{formSummaryText}</span>
                </button>
              )}

              {hasTemplateContent && !formCollapsed && (
                <>
                  {hasDescription && <div className="border-t pt-3" />}
                  {hasFormRows ? (
                    <TicketFormView form={ticketForm} />
                  ) : (
                    <TemplateFields templateData={ticket.template_data} omitValues={[ticket.description]} />
                  )}
                </>
              )}

              {!hasDescription && !hasTemplateContent && (
                <p className="text-sm italic text-muted-foreground">
                  Keine Beschreibung vorhanden
                </p>
              )}
            </CardContent>
          </Card>

          {ticket.attachments.length > 0 && (
            <Card className="py-0">
              <div className="flex items-center gap-1.5 border-b px-3 py-2">
                <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                <h2 className="text-xs font-semibold uppercase tracking-wide">Anhänge</h2>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {ticket.attachments.length}
                </span>
              </div>
              <ul className="divide-y">
                {ticket.attachments.map((filename) => (
                  <li key={filename} className="flex items-center gap-2 px-3 py-2">
                    <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <button
                      type="button"
                      onClick={() => setPreviewFile(filename)}
                      className="min-w-0 flex-1 truncate text-left text-xs hover:underline"
                    >
                      {filename}
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={() => setPreviewFile(filename)}
                      aria-label={`${filename} ansehen`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={() => void handleDownload(filename)}
                      disabled={downloading.has(filename)}
                      aria-label={`${filename} herunterladen`}
                    >
                      {downloading.has(filename) ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="history" className="gap-1.5 text-xs">
                <History className="h-3.5 w-3.5" /> Verlauf
                {history.length > 0 && (
                  <span className="font-mono text-[10px] tabular-nums opacity-70">
                    {history.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="todos" className="gap-1.5 text-xs">
                <ListTodo className="h-3.5 w-3.5" /> Aufgaben
                {openTodos > 0 && (
                  <span className="font-mono text-[10px] tabular-nums opacity-70">{openTodos}</span>
                )}
              </TabsTrigger>
              <TabsTrigger value="messages" className="gap-1.5 text-xs">
                <MessageSquare className="h-3.5 w-3.5" /> Nachrichten
                {ticket.ticketMessagesCount > 0 && (
                  <span className="font-mono text-[10px] tabular-nums opacity-70">
                    {ticket.ticketMessagesCount}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="related" className="gap-1.5 text-xs">
                <History className="h-3.5 w-3.5" /> Verwandt
              </TabsTrigger>
            </TabsList>

            <TabsContent value="history" className="mt-3 space-y-3">
              <Card className="py-0">
                <div className="border-b px-3 py-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide">Eintrag hinzufügen</h2>
                </div>
                <CardContent className="space-y-3 p-3">
                  <Textarea
                    value={entryText}
                    onChange={(e) => setEntryText(e.target.value)}
                    // Enter alone belongs to the text; the modifier saves.
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        if (!isSavingEntry && canSaveEntry) void handleSaveEntry();
                      }
                    }}
                    placeholder="Was wurde gemacht? (Strg+⏎ speichert)"
                    rows={3}
                    className="text-sm"
                  />
                  <div className="flex flex-wrap items-end gap-2">
                    <SaveStatusFields
                      compact
                      prefer="keep-open"
                      statusId={entryStatus}
                      onStatusChange={setEntryStatus}
                      appointment={entryAppointment}
                      onAppointmentChange={setEntryAppointment}
                    />
                    <div className="space-y-1">
                      <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Zeit (Min.)
                      </Label>
                      <Input
                        type="number"
                        min="1"
                        required
                        value={entryMinutes}
                        onChange={(e) => setEntryMinutes(e.target.value)}
                        placeholder="0"
                        className="h-8 w-[100px] text-xs"
                      />
                    </div>
                    <Button
                      onClick={handleSaveEntry}
                      disabled={isSavingEntry || !canSaveEntry}
                      size="sm"
                      className="ml-auto h-8 gap-1.5 text-xs"
                    >
                      {isSavingEntry && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Speichern
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {isLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }, (_, i) => (
                    <Card key={i} className="animate-pulse py-0">
                      <CardContent className="space-y-2 p-3">
                        <div className="h-3 w-1/4 rounded bg-muted" />
                        <div className="h-3 w-3/4 rounded bg-muted" />
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : history.length === 0 ? (
                // A failed load and an empty history used to look identical.
                <Card className={loadError ? 'border-destructive/40 py-0' : 'py-0'}>
                  <CardContent className="space-y-3 p-8 text-center">
                    {loadError ? (
                      <>
                        <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
                        <p className="text-xs text-muted-foreground">{loadError}</p>
                        <Button variant="outline" size="sm" onClick={() => void fetchHistory()}>
                          Erneut versuchen
                        </Button>
                      </>
                    ) : (
                      <>
                        <History className="mx-auto h-8 w-8 text-muted-foreground" />
                        <p className="text-xs text-muted-foreground">Noch keine Einträge</p>
                      </>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <ol className="space-y-2">
                  {history.map((entry) => (
                    <li key={entry.id}>
                      <Card className="py-0">
                        <CardContent className="space-y-1.5 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <User className="h-3 w-3 text-muted-foreground" />
                              <span className="text-xs font-medium">{entry.user?.name || '—'}</span>
                              {entry.status_name && (
                                <Badge
                                  variant="outline"
                                  className={`${TONE_BADGE[statusTone(entry.status_name)]} px-1.5 py-0 text-[10px]`}
                                >
                                  {entry.status_name}
                                </Badge>
                              )}
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                              {formatDate(entry.created_at)}
                            </span>
                          </div>

                          {entry.technician_reply && (
                            <HistoryText raw={entry.technician_reply} />
                          )}

                          {/* Two different numbers, and technicians care about
                              both: what was measured, and what the customer is
                              billed after rounding up to the billing block.
                              The old code divided the billed minutes by 60 and
                              labelled the result "minutes", so anything under
                              an hour displayed as 0. */}
                          {(entry.total_time > 0 || (entry.raw_time ?? 0) > 0) && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                              {entry.total_time > 0 && (
                                <span className="flex items-center gap-1">
                                  <Receipt className="h-3 w-3" />
                                  <span className="tabular-nums">
                                    {formatMinutes(entry.total_time)}
                                  </span>
                                  <span className="opacity-70">berechnet</span>
                                </span>
                              )}
                              {(entry.raw_time ?? 0) > 0 && (
                                <span className="flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  <span className="tabular-nums">
                                    {formatMinutes(Math.round((entry.raw_time ?? 0) / 60))}
                                  </span>
                                  <span className="opacity-70">erfasst</span>
                                </span>
                              )}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </li>
                  ))}
                </ol>
              )}
            </TabsContent>

            <TabsContent value="todos" className="mt-3 space-y-3">
              <Card className="py-0">
                <CardContent className="p-3">
                  <div className="flex gap-2">
                    <Input
                      value={newTodo}
                      onChange={(e) => setNewTodo(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddTodo()}
                      placeholder="Neue Aufgabe…"
                      disabled={isAddingTodo}
                      className="h-8 text-xs"
                    />
                    <Button
                      onClick={handleAddTodo}
                      disabled={isAddingTodo || !newTodo.trim()}
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      aria-label="Aufgabe hinzufügen"
                    >
                      {isAddingTodo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {todos.length === 0 ? (
                <Card className="py-0">
                  <CardContent className="p-8 text-center">
                    <ListTodo className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">Keine Aufgaben</p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="py-0">
                  <ul className="divide-y">
                    {todos.map((todo) => (
                      <li key={todo.id}>
                        <button
                          type="button"
                          onClick={() => void handleToggleTodo(todo.id, todo.checked)}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/50"
                        >
                          {todo.checked ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-tone-success" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <span
                            className={[
                              'flex-1 text-xs',
                              todo.checked ? 'text-muted-foreground line-through' : '',
                            ].join(' ')}
                          >
                            {todo.to_do}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="related" className="mt-3">
              <RelatedTickets ticket={ticket} onSelect={onSelectTicket} />
            </TabsContent>

            <TabsContent value="messages" className="mt-3">
              <TicketMessages ticketId={ticket.id} />
            </TabsContent>
          </Tabs>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          <TicketPlayerControls ticket={ticket} />

          <Card className="py-0">
            <div className="flex items-center gap-1.5 border-b px-3 py-2">
              <Building className="h-3.5 w-3.5 text-muted-foreground" />
              <h2 className="text-xs font-semibold uppercase tracking-wide">Kunde</h2>
            </div>
            <CardContent className="space-y-2 p-3">
              {/* Opens the customer's other tickets, which is the question a
                  customer name most often raises. */}
              <button
                type="button"
                onClick={() => setActiveTab('related')}
                className="w-full rounded text-left text-sm font-medium underline-offset-2 hover:underline"
                title="Weitere Tickets dieses Kunden"
              >
                {ticket.company?.name || '—'}
              </button>
              {ticket.company?.number && (
                <p className="font-mono text-[11px] text-muted-foreground">
                  {ticket.company.number}
                </p>
              )}
              {ticket.ticketUser && (
                <Meta icon={User} label="Ansprechpartner" value={ticket.ticketUser} />
              )}
              {ticket.ticketUserPhone && (
                <Meta icon={Phone} label="Telefon" value={ticket.ticketUserPhone} mono />
              )}
            </CardContent>
          </Card>

          <Card className="py-0">
            <div className="flex items-center gap-1.5 border-b px-3 py-2">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              <h2 className="text-xs font-semibold uppercase tracking-wide">Details</h2>
            </div>
            <CardContent className="space-y-2 p-3">
              <Meta icon={Calendar} label="Erstellt" value={formatDate(ticket.created_at)} mono />
              {ticket.ticket_start && (
                <Meta icon={Clock} label="Terminiert" value={formatDate(ticket.ticket_start)} mono />
              )}
              {ticket.ticketCreator && (
                <Meta icon={User} label="Ersteller" value={ticket.ticketCreator} />
              )}
              {ticket.ticketTerminatedUser && (
                <Meta icon={UserPlus} label="Zugewiesen" value={ticket.ticketTerminatedUser} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ForwardTicketDialog
        ticket={ticket}
        open={isForwardOpen}
        onOpenChange={setIsForwardOpen}
        onForwarded={() => void fetchHistory()}
      />

      <ScheduleTicketDialog
        ticket={isScheduleOpen ? ticket : null}
        onClose={() => setIsScheduleOpen(false)}
      />

      {previewFile && (
        <FilePreviewModal
          isOpen={Boolean(previewFile)}
          onClose={() => setPreviewFile(null)}
          filename={previewFile}
          ticketId={ticket.id}
          onDownload={() => void handleDownload(previewFile)}
          isDownloading={downloading.has(previewFile)}
        />
      )}
    </div>
  );
}

function Meta({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: typeof User;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={`break-words text-xs ${mono ? 'font-mono tabular-nums' : ''}`}>{value}</p>
      </div>
    </div>
  );
}

/** Minutes as `1:45 h` past the hour, plain minutes below it. */
const FORM_SEEN_KEY = 'ticketbase.formSeen';

function formSeen(): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(FORM_SEEN_KEY) ?? '[]') as number[]);
  } catch {
    return new Set();
  }
}

/** Remembers the last few hundred tickets whose form has been shown. */
function markFormSeen(ticketId: number) {
  const seen = [...formSeen()].filter((id) => id !== ticketId);
  seen.push(ticketId);
  try {
    localStorage.setItem(FORM_SEEN_KEY, JSON.stringify(seen.slice(-500)));
  } catch {
    // Not worth failing over: the form just stays expanded.
  }
}

/** "Drucker · HP LaserJet M404 · Papierstau, Offline · 1 Foto" */
function formSummary(answers: Array<{ values: string[]; files: string[] }>): string {
  const parts: string[] = [];
  let files = 0;
  for (const answer of answers) {
    files += answer.files.length;
    const text = answer.values.join(', ').replace(/\s+/g, ' ').trim();
    if (text) parts.push(text.length > 40 ? `${text.slice(0, 39)}…` : text);
  }
  const shown = parts.slice(0, 4);
  if (parts.length > shown.length) shown.push(`+${parts.length - shown.length}`);
  if (files > 0) shown.push(`${files} ${files === 1 ? 'Datei' : 'Dateien'}`);
  return shown.join(' · ') || 'Keine Angaben';
}

function formatMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0 Min.';
  if (minutes < 60) return `${minutes} Min.`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours}:${rest.toString().padStart(2, '0')} h`;
}

function formatDate(value: string): string {
  if (!value) return '—';
  const parsed = parseTicketDate(value);
  return parsed ? parsed.toLocaleString(undefined, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }) : value;
}

/**
 * A history entry's text, with any quoted email thread collapsed.
 *
 * Entries are often pasted mail. The backend strips the tags but leaves the
 * whitespace, so the text arrives with three or four blank lines between every
 * paragraph; normalizeTicketText collapses those.
 */
function HistoryText({ raw }: { raw: string }) {
  const [showQuoted, setShowQuoted] = useState(false);
  const { body, quoted } = splitQuotedReply(normalizeTicketText(raw));

  return (
    <div className="space-y-1.5">
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{body}</p>

      {quoted && (
        <>
          <button
            type="button"
            onClick={() => setShowQuoted((open) => !open)}
            className="text-[11px] text-muted-foreground underline-offset-2 hover:underline"
          >
            {showQuoted ? 'Zitierten Verlauf ausblenden' : 'Zitierten Verlauf anzeigen'}
          </button>
          {showQuoted && (
            <p className="whitespace-pre-wrap border-l-2 pl-3 text-xs leading-relaxed text-muted-foreground">
              {quoted}
            </p>
          )}
        </>
      )}
    </div>
  );
}
