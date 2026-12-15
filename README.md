# Ticketbase Desktop

A desktop client for the Ticketbase ticket system (`itm.ticketbase.net`), built with Tauri 2, React and TypeScript. It runs on Windows, macOS (Apple Silicon) and Linux and updates itself from GitHub Releases.

The interface is in German.

## Features

- **Dashboard, Tickets, Heute, Wiki, Berichte** – tabs in the titlebar, switched with Ctrl/⌘ + 1–5.
- **Ticket board** – new, mine and all tickets, with a forgiving search (ID, text, customer, structured filters), customer suggestions, a hover preview and a row menu. Closed tickets are reachable through the archive search.
- **Ticket view** – opens beside the list on wide windows (from 1280 px) or in its own window. Messages, history entries with status changes, template forms, related tickets, forwarding, scheduling an appointment, and the arrow keys to move between tickets.
- **Time tracking** – start, pause and resume a timer per ticket. A running timer shows as a pill in the titlebar and survives restarts and extra windows.
- **Heute** – your day on a timeline with appointments and free time, your open tickets without an appointment, and the tickets you booked time on today.
- **New tickets** – including ones created from template forms.
- **Attachments** – previews for images, PDFs (pdf.js, with zoom) and `.eml` emails, including attachments inside an email.
- **Notifications** – new pool tickets (off by default) and new messages on your tickets, collected in a notification hub. Clicking one raises the app.
- **Wiki and reports** – searchable wiki articles and the backend's reports.
- **Command palette** (Ctrl/⌘ + K), keyboard shortcuts (`?` lists them), dark mode, availability status.
- **Auto-update** – checks GitHub Releases and shows the release notes before installing.
- **Single instance** – launching the app again raises the existing window.

## How it works

The backend's ticket list has no pagination and rebuilds every open ticket on each request, so the app does not call it from the UI. Instead:

- A **sync engine** in Rust (`src-tauri/src/sync`) runs once per app, not per window. It pulls tickets from the API on an interval and writes them to a local **SQLite store** (`src-tauri/src/store`).
- Every window reads from that store, so lists open instantly and stay consistent across windows. Changes are announced to all windows with `sync://changed` and `sync://status` events.
- The store also keeps what the API does not return: when a timer started, when a ticket first showed a status, and closed tickets fetched on demand (marked archived so the sync does not purge them).
- Actions such as saving an entry, forwarding or creating a ticket go through the API client in `src/lib/api.ts` (and `src-tauri/src/api` for the sync side).

The backend is used as it is; the client works around its gaps rather than requiring changes to it.

## Tech stack

| Area | Used |
| --- | --- |
| Shell | Tauri 2 (Rust), plugins for HTTP, fs, notifications, updater, process, single-instance |
| Local data | SQLite via `rusqlite`, `reqwest`, `tokio` |
| Frontend | React 18, TypeScript, Vite 6 |
| UI | Tailwind CSS 4, Radix UI / shadcn-style components, Lucide icons, Sonner toasts, IBM Plex fonts |
| Other | pdf.js, zod |
| Tests | Vitest (frontend), `cargo test` (store and sync) |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 20 or newer
- [Rust](https://rustup.rs/), latest stable
- The [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS (WebView2 on Windows, `libwebkit2gtk-4.1-dev` and friends on Linux)

### Run in development

```bash
git clone https://github.com/Jackolix/ticketbase-desktop.git
cd ticketbase-desktop
npm install
npm run tauri dev
```

`npm install` also copies the pdf.js worker and assets into `public/`.

### Preview harness (no backend, no Rust)

For working on layout, the frontend can run in a normal browser against fixtures:

```bash
npm run dev
```

Then open <http://localhost:1420/?preview=1>. The `?preview` switch replaces every Tauri call with the fake backend in `src/dev/previewBackend.ts`. It only exists in dev builds.

### Build

```bash
npm run tauri build
```

Installers end up in `src-tauri/target/release/bundle/`. The `prebuild` step writes the version from `package.json` and the updater endpoint into `src-tauri/tauri.conf.json`.

### Useful commands

| Command | What it does |
| --- | --- |
| `npm run tauri dev` | Run the app with hot reload |
| `npm run dev` | Frontend only (use with `?preview=1`) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` / `npm run lint:fix` | ESLint |
| `npm test` / `npm run test:watch` | Vitest |
| `cargo test` (in `src-tauri`) | Rust tests for the store and sync |
| `npm run tauri build` | Production build for the current platform |

## Configuration

The API base URL is `https://itm.ticketbase.net/api`. It is set in two places, which must match:

- `src/lib/api.ts` (frontend API client)
- `src-tauri/src/api/client.rs` (`DEFAULT_BASE_URL`, used by the sync engine)

There are no environment variables for the app itself. The build scripts read `APP_VERSION` and `GITHUB_REPOSITORY` if set (see `scripts/update-config.js`).

## Project layout

```
src/
  components/     pages (dashboard, tickets, today, wiki, reports, settings) and UI
  contexts/       auth, tickets, notifications, theme, updater
  lib/            API client, search, forms, reports, parsers (with tests next to them)
  dev/            preview harness fixtures
src-tauri/src/
  api/            Rust API client and models
  store/          SQLite store
  sync/           sync engine
  commands.rs     Tauri commands the frontend calls
scripts/          config update, pdf.js assets, updater manifest
```

## Releases and CI

Three GitHub Actions workflows:

- **Quality** (`quality.yml`) – on every push and PR to `main`: typecheck, lint, Vitest, plus `cargo clippy` and `cargo test`.
- **Build and Release** (`build.yml`) – on pushes to `main` and on tags. Builds Windows, macOS (Apple Silicon) and Linux. On a `v*` tag it creates the GitHub release, uploads the installers and, once every platform is done, writes `latest.json` for the updater.
- **Dev build** (`dev-build.yml`) – on `develop`, `dev` and `feature/*` branches; uploads unsigned builds as workflow artifacts.

To release, bump the version in `package.json`, `package-lock.json` and `src-tauri/tauri.conf.json`, commit it as "Release x.y.z", then tag and push:

```bash
git tag v1.9.0
git push origin main v1.9.0
```

Signing secrets and the updater key are described in [DEPLOYMENT.md](./DEPLOYMENT.md).

## Installing

Download the latest version from [Releases](https://github.com/Jackolix/ticketbase-desktop/releases/latest):

- **Windows** – `.msi` or `-setup.exe`. The app is unsigned, so SmartScreen may warn: "More info" → "Run anyway".
- **macOS** – the `aarch64` `.dmg` (Apple Silicon only; there is no Intel build). The app is ad-hoc signed, so the first time right-click it and choose "Open", or allow it under System Settings → Privacy & Security.
- **Linux** – the `.AppImage` (`chmod +x` it first) or the `.deb` (`sudo apt install ./file.deb`).

After that, the app updates itself.

## Troubleshooting

- **Build fails on the first run** – check `rustc --version` and the Tauri system dependencies for your OS.
- **Nothing loads after login** – the sync indicator in the titlebar shows the last sync and any error. Check that the API URL is reachable.
- **Debug panel** – in `npm run tauri dev`, Ctrl + Shift + D opens a panel with sync state and performance data. It is not available in release builds.
