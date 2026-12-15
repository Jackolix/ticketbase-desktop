import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { TicketsProvider, useTickets } from "./contexts/TicketsContext";
import { ShortcutHelp } from "./components/ShortcutHelp";
import { UpdaterProvider } from "./contexts/UpdaterContext";
import { NotificationProvider } from "./contexts/NotificationContext";
import { CustomLoginForm } from "./components/auth/CustomLoginForm";
import { Dashboard } from "./components/dashboard/Dashboard";
import { TicketBoard } from "./components/tickets/TicketBoard";
import { TicketDetail } from "./components/tickets/TicketDetail";
import { NewTicketForm } from "./components/tickets/NewTicketForm";
import { Settings } from "./components/settings/Settings";
import { Reports } from "./components/reports/Reports";
import { WikiSearch } from "./components/WikiSearch";
import { TodayView } from "./components/today/TodayView";
import { TicketWindow } from "./components/tickets/TicketWindow";
import { UpdateNotification } from "./components/ui/UpdateNotification";
import { DebugPanel } from "./components/debug/DebugPanel";
import { Toaster } from "./components/ui/sonner";
import { Ticket } from "./types/api";
import { getTicket } from "./lib/sync";
import { WindowManager } from "./lib/windowManager";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { SyncIndicator } from "./components/SyncIndicator";
import { NotificationHub } from "./components/NotificationHub";
import { RunningTimerPill } from "./components/RunningTimerPill";
import { Titlebar } from "./components/Titlebar";
import { CommandPalette } from "./components/CommandPalette";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { useHotkey } from "./hooks/useHotkey";
import { isEditableTarget } from "./lib/hotkeys";
import { NAVIGATION, TopNav } from "./components/TopNav";
import { UserMenu } from "./components/UserMenu";

function AppContent() {
  const { isAuthenticated, isLoading } = useAuth();
  const { setActiveTab, tickets } = useTickets();
  const [currentView, setCurrentView] = useState("dashboard");
  /**
   * The tickets opened on top of each other.
   *
   * A stack rather than one ticket, so that following a related ticket and
   * then going back returns to the one you came from instead of dumping you
   * on the list. Opening from the list or the palette starts a new stack;
   * following a link from inside a ticket pushes onto it.
   */
  const [ticketStack, setTicketStack] = useState<Ticket[]>([]);
  const selectedTicket = ticketStack.length > 0 ? ticketStack[ticketStack.length - 1] : null;
  const [isLoadingTicket, setIsLoadingTicket] = useState(false);
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  /**
   * Wide enough to keep the ticket list beside an open ticket.
   *
   * Below this, opening a ticket replaces the list, as it always has. Above
   * it, the list stays on the left and the ticket opens on the right, so
   * working down a queue is a click (or an arrow key) per ticket instead of
   * open, read, back, find your place, open the next.
   *
   * 1280 rather than the 1500 it needed with a sidebar: the navigation now
   * lives in the titlebar, so the content has the whole window width.
   */
  const isWide = useMediaQuery("(min-width: 1280px)");

  // Global shortcuts: Ctrl/Cmd+K opens the palette, Ctrl+Shift+D the debug panel.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowPalette((open) => !open);
        return;
      }
      if (event.ctrlKey && event.shiftKey && event.key === 'D') {
        event.preventDefault();
        setShowDebugPanel((open) => !open);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cleanup temp files on app shutdown
  useEffect(() => {
    const handleBeforeUnload = () => {
      WindowManager.cleanupAllTempFiles();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const loadTicketById = useCallback(async (ticketId: number) => {
    setIsLoadingTicket(true);
    try {
      // Served from the local store when the ticket has been synced, which is
      // both instant and complete — the network fallback loses attachments,
      // pool and message count because getTicketById loads fewer relations.
      const ticket = await getTicket(ticketId);
      if (ticket) {
        setTicketStack([ticket]);
        setCurrentView("tickets");
      } else {
        console.error('Ticket not found:', ticketId);
        // Fallback to dashboard if ticket not found
        setCurrentView("dashboard");
        setTicketStack([]);
      }
    } catch (error) {
      console.error('Failed to load ticket by ID:', error);
      // Fallback to dashboard if error
      setCurrentView("dashboard");
      setTicketStack([]);
    } finally {
      setIsLoadingTicket(false);
    }
  }, []);

  // Check URL for ticket routing on mount, and clean up old temp files.
  useEffect(() => {
    if (!isAuthenticated) return;

    const ticketMatch = window.location.hash.match(/^#\/ticket\/(\d+)$/);
    if (ticketMatch) {
      void loadTicketById(parseInt(ticketMatch[1], 10));
    } else {
      setCurrentView("dashboard");
      setTicketStack([]);
    }

    WindowManager.cleanupOldTempFiles();
  }, [isAuthenticated, loadTicketById]);

  // A clicked notification raises this window and asks it to show a ticket.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void listen<number>('navigate://ticket', (event) => {
      void loadTicketById(event.payload);
    }).then((off) => {
      if (disposed) off();
      else unlisten = off;
    });

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [loadTicketById]);

  const handleViewChange = (view: string) => {
    setCurrentView(view);
    setTicketStack([]);
    // Clear URL hash when navigating away from ticket
    if (window.location.hash.startsWith('#/ticket/')) {
      window.location.hash = '';
    }
  };

  const handleTicketSelect = (ticket: Ticket, preserveCurrentTab?: boolean) => {
    // Pick the tab the ticket actually lives in.
    //
    // This used to branch on whether an "advanced search" had loaded a second,
    // wider copy of the ticket data. The store makes every synced ticket
    // available to the normal lists, so there is only one source to check.
    if (!preserveCurrentTab) {
      if (tickets.my_tickets.some((t) => t.id === ticket.id)) {
        setActiveTab('my');
      } else if (tickets.new_tickets.some((t) => t.id === ticket.id)) {
        setActiveTab('new');
      } else if (tickets.all_tickets.some((t) => t.id === ticket.id)) {
        setActiveTab('all');
      } else {
        // Closed, or otherwise outside every live list — going back would
        // otherwise land on a tab the ticket is not in.
        setActiveTab('archive');
      }
    }

    setTicketStack([ticket]);
    setCurrentView("tickets");
  };

  /** Follows a link from inside a ticket, keeping the way back. */
  const handleRelatedSelect = (ticket: Ticket) => {
    setTicketStack((stack) => {
      // Re-opening the ticket you are already on would make Back a no-op.
      if (stack.length > 0 && stack[stack.length - 1].id === ticket.id) return stack;
      return [...stack, ticket];
    });
    setCurrentView("tickets");
  };

  // Ctrl+1…5 for the tabs in the titlebar, Ctrl+N for a new ticket.
  //
  // Not from inside a text field: modifier shortcuts are otherwise allowed
  // while typing, and leaving the page would throw away a half-written work
  // entry or ticket. The browser's own Ctrl+N (a new window) is suppressed
  // either way.
  const navigateByKey = (view: string) => (event: KeyboardEvent) => {
    event.preventDefault();
    if (isEditableTarget(event.target)) return;
    handleViewChange(view);
  };
  useHotkey('mod+1', navigateByKey(NAVIGATION[0].view));
  useHotkey('mod+2', navigateByKey(NAVIGATION[1].view));
  useHotkey('mod+3', navigateByKey(NAVIGATION[2].view));
  useHotkey('mod+4', navigateByKey(NAVIGATION[3].view));
  useHotkey('mod+5', navigateByKey(NAVIGATION[4].view));
  useHotkey('mod+n', navigateByKey('new-ticket'));

  const handleTicketBack = () => {
    setTicketStack((stack) => stack.slice(0, -1));
    setCurrentView("tickets");
    // Only the last step out of the stack leaves ticket routing behind.
    if (ticketStack.length <= 1 && window.location.hash.startsWith('#/ticket/')) {
      window.location.hash = '';
    }
  };

  // Every screen needs the titlebar: with decorations disabled there is no OS
  // frame, so without it the window cannot be moved, minimised or closed.
  if (isLoading || isLoadingTicket) {
    return (
      <div className="flex h-screen flex-col overflow-hidden bg-background">
        <Titlebar title="Ticketbase" />
        <div className="flex flex-1 items-center justify-center">
          <div className="text-center space-y-4">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center mx-auto animate-pulse">
              <div className="w-4 h-4 bg-primary-foreground rounded" />
            </div>
            <p className="text-muted-foreground">
              {isLoadingTicket ? "Loading ticket..." : "Loading..."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-screen flex-col overflow-hidden bg-background">
        <Titlebar title="Ticketbase" />
        <div className="flex-1 overflow-auto">
          <CustomLoginForm />
        </div>
        <UpdateNotification />
      </div>
    );
  }

  const getBreadcrumbTitle = () => {
    if (selectedTicket) return `Ticket #${selectedTicket.id}`;

    switch (currentView) {
      case "dashboard": return "Dashboard";
      case "tickets": return "Tickets";
      case "new-ticket": return "Neues Ticket";
      case "settings": return "Einstellungen";
      case "today": return "Heute";
      case "wiki": return "Wissensdatenbank";
      case "reports": return "Berichte";
      default: return "Dashboard";
    }
  };

  // The list and the ticket side by side: only from the board, where the list
  // is what you came from. A ticket opened from the Dashboard, Today or a
  // notification still takes the whole page.
  const isSplit = isWide && currentView === "tickets" && selectedTicket !== null;

  const renderContent = () => {
    if (isSplit && selectedTicket) {
      return (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(380px,2fr)_minmax(0,3fr)] gap-4">
          <div className="flex min-h-0 flex-col">
            <TicketBoard onTicketSelect={handleTicketSelect} selectedId={selectedTicket.id} />
          </div>
          <div className="min-h-0 overflow-y-auto rounded-lg border bg-background p-4">
            <TicketDetail
              key={selectedTicket.id}
              ticket={selectedTicket}
              onBack={handleTicketBack}
              onSelectTicket={handleRelatedSelect}
              variant="pane"
            />
          </div>
        </div>
      );
    }

    // If a ticket is selected, always show the ticket detail view
    if (selectedTicket) {
      return (
        <TicketDetail
          // Remounts on navigation, so a related ticket does not inherit the
          // previous one's open tab, scroll offset or loaded history.
          key={selectedTicket.id}
          ticket={selectedTicket}
          onBack={handleTicketBack}
          onSelectTicket={handleRelatedSelect}
        />
      );
    }

    switch (currentView) {
      case "dashboard":
        return <Dashboard onTicketSelect={handleTicketSelect} />;
      case "tickets":
        return <TicketBoard onTicketSelect={handleTicketSelect} />;
      case "new-ticket":
        return <NewTicketForm onOpenTicket={(id) => void loadTicketById(id)} />;
      case "settings":
        return <Settings />;
      case "today":
        return <TodayView onTicketSelect={handleTicketSelect} />;
      case "wiki":
        return <WikiSearch />;
      case "reports":
        return <Reports />;
      default:
        return <Dashboard onTicketSelect={handleTicketSelect} />;
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* All of the app's chrome lives in the window frame: the places on the
          left, what is going on and who you are on the right. There is no
          sidebar, so the content below has the window's full width. */}
      <Titlebar leading={<TopNav currentView={currentView} onViewChange={handleViewChange} />}>
        <RunningTimerPill onOpenTicket={(id) => void loadTicketById(id)} />
        <SyncIndicator />
        <NotificationHub onOpenTicket={(id) => void loadTicketById(id)} />
        <UserMenu
          isSettingsActive={currentView === "settings"}
          onOpenSettings={() => handleViewChange("settings")}
        />
      </Titlebar>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* min-h-0 plus overflow-y-auto is what actually lets long pages scroll:
            without it the flex child grows past the viewport and is clipped. */}
        {/* The ticket board scrolls its own list — it has a sticky table
            header and remembers an offset per tab, neither of which works if
            an outer container is the thing actually scrolling. Everywhere
            else, this is the scroller. */}
        <div
          className={`min-h-0 flex-1 p-4 ${
            currentView === 'tickets' && (!selectedTicket || isSplit)
              ? // `flex flex-col` is load-bearing: without it this is a block
                // container, the board's own `flex-1` means nothing, and it
                // grows to fit every row instead of scrolling inside itself.
                'flex flex-col overflow-hidden'
              : 'overflow-y-auto'
          }`}
        >
          <ErrorBoundary
            label={selectedTicket ? `ticket #${selectedTicket.id}` : getBreadcrumbTitle().toLowerCase()}
            resetKey={selectedTicket ? `ticket-${selectedTicket.id}` : currentView}
          >
            {renderContent()}
          </ErrorBoundary>
        </div>
      </div>
      <CommandPalette
        open={showPalette}
        onOpenChange={setShowPalette}
        onNavigate={handleViewChange}
        onSelectTicket={(ticket) => handleTicketSelect(ticket)}
      />
      <ShortcutHelp />
      <UpdateNotification />
      <DebugPanel
        isVisible={showDebugPanel && process.env.NODE_ENV === 'development'}
        onClose={() => setShowDebugPanel(false)}
      />
      <Toaster />
    </div>
  );
}

function App() {

  // Check if this is a ticket window (has ticketWindow=true query parameter)
  const isTicketWindow = new URLSearchParams(window.location.search).get('ticketWindow') === 'true';
  
  // Get ticket ID from URL hash
  const hash = window.location.hash;
  const ticketMatch = hash.match(/^#\/ticket\/(\d+)$/);
  const ticketId = ticketMatch ? ticketMatch[1] : null;
  
  if (isTicketWindow && ticketId) {
    return (
      <ThemeProvider>
        <UpdaterProvider>
          <AuthProvider>
            <TicketsProvider>
              <NotificationProvider>
                <TicketWindow ticketId={ticketId} />
                <Toaster />
              </NotificationProvider>
            </TicketsProvider>
          </AuthProvider>
        </UpdaterProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <UpdaterProvider>
        <AuthProvider>
          <TicketsProvider>
            <NotificationProvider>
              <AppContent />
            </NotificationProvider>
          </TicketsProvider>
        </AuthProvider>
      </UpdaterProvider>
    </ThemeProvider>
  );
}

export default App;
