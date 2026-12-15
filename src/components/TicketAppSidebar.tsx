import * as React from "react"
import {
  Home,
  Ticket,
  Plus,
  Calendar,
  BarChart3,
  Book,
} from "lucide-react"

import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarGroup,
  SidebarGroupContent,
} from "@/components/ui/sidebar"
import { useAuth } from "@/contexts/AuthContext"

interface TicketAppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  currentView: string;
  onViewChange: (view: string) => void;
}

const NAVIGATION = [
  { title: "Dashboard", url: "dashboard", icon: Home },
  { title: "Tickets", url: "tickets", icon: Ticket },
  { title: "Heute", url: "today", icon: Calendar },
  { title: "Wiki", url: "wiki", icon: Book },
  { title: "Berichte", url: "reports", icon: BarChart3 },
] as const;

/**
 * Navigation, and nothing else.
 *
 * The sidebar used to carry a second "Settings & Actions" group — settings,
 * the theme switch and availability — plus a separate logout row, which made
 * it wide and tall for three things touched once a day. Those now live in the
 * user menu at the bottom, and availability shows as a dot on the avatar so
 * it is still visible at a glance.
 *
 * The selected item is marked with the brand accent: a bar on the left edge
 * and the icon in the brand ink. The old pulsing icon is gone — motion on a
 * thing that never changes while you look at it only draws the eye away.
 */
export function TicketAppSidebar({ currentView, onViewChange, ...props }: TicketAppSidebarProps) {
  const { user } = useAuth();

  const handleNavClick = (url: string, e: React.MouseEvent) => {
    e.preventDefault();
    onViewChange(url);
  };

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="px-3 pb-2 pt-3 group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-2.5 group-data-[collapsible=icon]:justify-center">
          <img src="/logo.png" alt="" className="h-7 w-7 shrink-0 object-contain" />
          <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-semibold text-foreground">Ticketbase</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {user?.role?.name
                ? user.role.name.charAt(0).toUpperCase() + user.role.name.slice(1)
                : 'User'}
            </p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1.5">
        <SidebarGroup className="px-1">
          <SidebarGroupContent>
            {/* The one action, set apart from the places. */}
            <SidebarMenu className="mb-3 group-data-[collapsible=icon]:items-center">
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={currentView === "new-ticket"}
                  tooltip="Neues Ticket"
                  className="h-9 border border-sidebar-border px-2.5 data-[active=true]:border-brand-ink/60"
                >
                  <a href="#" onClick={(e) => handleNavClick("new-ticket", e)}>
                    <Plus className="h-4 w-4" />
                    <span className="font-medium">Neues Ticket</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>

            <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
              {NAVIGATION.map((item) => {
                const isActive = currentView === item.url;
                return (
                  <SidebarMenuItem key={item.url} className="relative">
                    {isActive && (
                      <span
                        aria-hidden
                        className="absolute -left-2.5 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand group-data-[collapsible=icon]:-left-1.5"
                      />
                    )}
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.title}
                      className="h-9 px-2.5"
                    >
                      <a href="#" onClick={(e) => handleNavClick(item.url, e)}>
                        <item.icon className={`h-4 w-4 ${isActive ? 'text-brand-ink' : ''}`} />
                        <span className="font-medium">{item.title}</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-1.5">
        <NavUser
          isSettingsActive={currentView === "settings"}
          onOpenSettings={() => onViewChange("settings")}
        />
      </SidebarFooter>
    </Sidebar>
  )
}
