import { ChevronsUpDown, Loader2, LogOut, Moon, Settings, Sun } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { Switch } from "@/components/ui/switch"
import { useAuth } from "@/contexts/AuthContext"
import { useTheme } from "@/contexts/ThemeContext"
import { useAvailability } from "@/hooks/useAvailability"

interface NavUserProps {
  isSettingsActive: boolean;
  onOpenSettings: () => void;
}

/**
 * The signed-in user, and everything that is about them rather than about a
 * place in the app: availability, theme, settings, logout.
 *
 * This replaces the shadcn example menu, which still offered "Upgrade to Pro",
 * "Billing" and a logout item that did nothing.
 */
export function NavUser({ isSettingsActive, onOpenSettings }: NavUserProps) {
  const { isMobile } = useSidebar()
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { isAvailable, isBusy, toggle: toggleAvailability } = useAvailability()

  const name = user?.name ?? "User"
  const initials = name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
  const availabilityLabel =
    isAvailable === null ? "Status…" : isAvailable ? "Verfügbar" : "Nicht verfügbar"

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              tooltip={`${name} · ${availabilityLabel}`}
              isActive={isSettingsActive}
              className="h-11 px-2 data-[state=open]:bg-sidebar-accent"
            >
              <span className="relative shrink-0">
                <Avatar className="h-7 w-7 rounded-md">
                  <AvatarImage src={user?.profile_photo_url} alt={name} />
                  <AvatarFallback className="rounded-md text-[11px]">{initials}</AvatarFallback>
                </Avatar>
                {/* Availability decides whether tickets are assigned to you,
                    so it stays visible even with the menu closed. */}
                <span
                  aria-hidden
                  className={[
                    "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-sidebar",
                    isAvailable ? "bg-tone-success" : "bg-muted-foreground/50",
                  ].join(" ")}
                />
              </span>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">{name}</span>
                <span className="truncate text-[11px] text-muted-foreground">{availabilityLabel}</span>
              </span>
              <ChevronsUpDown className="ml-auto size-3.5 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            className="min-w-60 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={6}
          >
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />

            {/* A switch, not a menu item that closes the menu: the state is
                the point, so it should be seen changing. */}
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault()
                void toggleAvailability()
              }}
              disabled={isAvailable === null || isBusy}
              className="justify-between"
            >
              <span className="flex items-center gap-2">
                {isBusy ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <span
                    aria-hidden
                    className={`mx-[3px] h-2.5 w-2.5 rounded-full ${isAvailable ? "bg-tone-success" : "bg-muted-foreground/50"}`}
                  />
                )}
                Verfügbar für Zuweisungen
              </span>
              <Switch checked={!!isAvailable} tabIndex={-1} className="pointer-events-none" />
            </DropdownMenuItem>

            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault()
                toggleTheme()
              }}
              className="justify-between"
            >
              <span className="flex items-center gap-2">
                {theme === "dark" ? <Moon /> : <Sun />}
                Dunkles Design
              </span>
              <Switch checked={theme === "dark"} tabIndex={-1} className="pointer-events-none" />
            </DropdownMenuItem>

            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenSettings}>
              <Settings />
              Einstellungen
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={logout}>
              <LogOut />
              Abmelden
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
