import { BarChart3, Book, Calendar, Home, Plus, Ticket } from 'lucide-react';

import { formatHotkey } from '@/lib/hotkeys';

export const NAVIGATION = [
  { view: 'dashboard', label: 'Dashboard', icon: Home },
  { view: 'tickets', label: 'Tickets', icon: Ticket },
  { view: 'today', label: 'Heute', icon: Calendar },
  { view: 'wiki', label: 'Wiki', icon: Book },
  { view: 'reports', label: 'Berichte', icon: BarChart3 },
] as const;

interface TopNavProps {
  currentView: string;
  onViewChange: (view: string) => void;
}

/**
 * The app's places, as tabs in the window's titlebar.
 *
 * This replaces the sidebar, which after the user menu took over availability,
 * theme, settings and logout held only five links and a button — a whole
 * column for that. Moving them up gives the board and the ticket view the
 * width back.
 *
 * The titlebar is also the only way to drag a frameless window, so the tabs
 * sit on the left and keep to their own width: the stretch between them and
 * the controls on the right stays a drag region. On a narrow window the labels
 * drop and the tabs become icons with tooltips.
 *
 * Ctrl+1…5 switch tabs and Ctrl+N starts a new ticket; App binds them.
 */
export function TopNav({ currentView, onViewChange }: TopNavProps) {
  return (
    <nav aria-label="Hauptnavigation" className="flex h-full items-stretch gap-0.5">
      <img src="/logo.png" alt="Ticketbase" className="mx-1.5 h-5 w-5 self-center object-contain" />

      {NAVIGATION.map((item, index) => {
        const active = currentView === item.view;
        return (
          <button
            key={item.view}
            type="button"
            onClick={() => onViewChange(item.view)}
            aria-current={active ? 'page' : undefined}
            title={`${item.label} (${formatHotkey(`mod+${index + 1}`)})`}
            className={[
              'relative flex items-center gap-1.5 px-2.5 text-[13px] font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring',
              active
                ? 'text-foreground'
                : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground',
            ].join(' ')}
          >
            <item.icon className={`h-4 w-4 shrink-0 ${active ? 'text-brand-ink' : ''}`} />
            <span className="hidden min-[1100px]:inline">{item.label}</span>
            {active && (
              <span aria-hidden className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-t-full bg-brand" />
            )}
          </button>
        );
      })}

      <button
        type="button"
        onClick={() => onViewChange('new-ticket')}
        aria-current={currentView === 'new-ticket' ? 'page' : undefined}
        title={`Neues Ticket (${formatHotkey('mod+n')})`}
        className={[
          'ml-2 flex items-center gap-1 self-center rounded-md border px-2 py-1 text-xs font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          currentView === 'new-ticket'
            ? 'border-brand-ink/60 bg-brand-soft text-foreground'
            : 'border-border text-muted-foreground hover:bg-sidebar-accent hover:text-foreground',
        ].join(' ')}
      >
        <Plus className="h-3.5 w-3.5" />
        <span className="hidden min-[1100px]:inline">Neu</span>
      </button>
    </nav>
  );
}
