import { Loader2, LogOut, Moon, Settings, Sun } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Switch } from "@/components/ui/switch"
import { useAuth } from "@/contexts/AuthContext"
import { useTheme } from "@/contexts/ThemeContext"
import { useAvailability } from "@/hooks/useAvailability"

interface UserMenuProps {
  isSettingsActive: boolean;
  onOpenSettings: () => void;
}

/**
 * The signed-in user, as an avatar at the right of the titlebar, and
 * everything that is about them rather than about a place in the app:
 * availability, theme, settings, logout.
 *
 * Availability decides whether tickets get assigned to you, so it stays
 * visible with the menu closed, as a dot on the avatar.
 */
export function UserMenu({ isSettingsActive, onOpenSettings }: UserMenuProps) {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { isAvailable, isBusy, toggle: toggleAvailability } = useAvailability()

  const name = user?.name ?? "User"
  const initials = name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
  const availabilityLabel =
    isAvailable === null ? "Status…" : isAvailable ? "Verfügbar" : "Nicht verfügbar"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${name} · ${availabilityLabel}`}
          title={`${name} · ${availabilityLabel}`}
          className={[
            "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors",
            "hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            "data-[state=open]:bg-sidebar-accent",
            isSettingsActive ? "bg-sidebar-accent" : "",
          ].join(" ")}
        >
          <Avatar className="h-6 w-6 rounded-md">
            <AvatarImage src={user?.profile_photo_url} alt={name} />
            <AvatarFallback className="rounded-md text-[10px]">{initials}</AvatarFallback>
          </Avatar>
          <span
            aria-hidden
            className={[
              "absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-sidebar",
              isAvailable ? "bg-tone-success" : "bg-muted-foreground/50",
            ].join(" ")}
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="min-w-60 rounded-lg" side="bottom" align="end" sideOffset={6}>
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        {/* Switches rather than items that close the menu: the state is the
            point, so it should be seen changing. */}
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
  )
}
