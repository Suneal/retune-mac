# Retune

Local-first, AI-native visual UI/UX builder for Next.js projects. Open any Next.js project, visualize its pages on an infinite canvas, visually edit React components, and persist changes back to source code.

## Prerequisites

Before running Retune, make sure the following are installed on your machine:

| Tool | Version | Install |
|------|---------|---------|
| **Node.js** | 20+ | [nodejs.org](https://nodejs.org) or `nvm install 20` |
| **Rust** | 1.77+ | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` |
| **Tauri CLI** | 2.x | Installed via `npm install` (local devDependency) |

### Platform-specific dependencies

**macOS** — Xcode Command Line Tools:
```bash
xcode-select --install
```

**Ubuntu / Debian**:
```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

**Windows** — Install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the "Desktop development with C++" workload, plus [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).

## Quick Start

```bash
# 1. Clone the repo
git clone <repo-url> retune
cd retune

# 2. Install frontend dependencies
npm install

# 3. Run in development mode (starts Vite + Tauri together)
npm run tauri:dev
```

This launches the Tauri desktop window with hot-reload enabled. Vite serves the frontend on `localhost:1420` and the Tauri Rust backend compiles and runs automatically.

## Available Scripts

| Command | What it does |
|---------|-------------|
| `npm run dev` | Start Vite dev server only (frontend, no desktop shell) |
| `npm run tauri:dev` | Start full desktop app in dev mode (frontend + Rust backend) |
| `npm run tauri:build` | Build production desktop app for current platform |
| `npm run build` | TypeScript check + Vite production build (frontend only) |
| `npm run typecheck` | Run TypeScript compiler in check-only mode |
| `npm run lint` | Lint all TypeScript/React source files |
| `npm run lint:fix` | Lint and auto-fix issues |
| `npm run format` | Format source files with Prettier |
| `npm run test` | Run unit tests with Vitest |
| `npm run test:e2e` | Run end-to-end tests with Playwright |

## Development Workflow

### Frontend only (fast iteration on UI)

```bash
npm run dev
```

Opens the app at `http://localhost:1420` in your browser. Tauri IPC calls will fail, but this is useful for rapidly iterating on canvas rendering, inspector UI, AI panel layout, etc.

### Full desktop app

```bash
npm run tauri:dev
```

First run compiles the Rust backend (may take 2-3 minutes). Subsequent runs are fast due to incremental compilation. The app launches in a native window with full IPC, file system access, and shell integration.

### Running tests

```bash
# Unit tests (watch mode)
npm run test

# Unit tests (single run, CI)
npx vitest run

# E2E tests
npm run test:e2e
```

### Type checking

```bash
npm run typecheck
```

Runs the TypeScript compiler across the entire frontend codebase without emitting files. Useful as a pre-commit check.

## Project Structure

```
retune/
├── src/                           # Frontend (React + TypeScript)
│   ├── app/                       # Root App shell and layout
│   ├── components/
│   │   ├── canvas/                # Infinite canvas engine
│   │   │   ├── core/              #   Viewport, page frame rendering
│   │   │   ├── overlays/          #   Selection highlights, snap guides
│   │   │   └── minimap/           #   Bird's-eye navigator
│   │   ├── inspector/             # Component inspection sidebar
│   │   │   ├── props/             #   Type-aware prop editors
│   │   │   ├── styles/            #   Visual style controls
│   │   │   └── layout/            #   Flex/grid layout editors
│   │   ├── editor/                # Visual editing tools
│   │   │   ├── drag-drop/         #   Reorder within containers
│   │   │   ├── palette/           #   Component library panel
│   │   │   └── responsive/        #   Breakpoint preview toggle
│   │   ├── variants/              # Design exploration
│   │   │   ├── manager/           #   Create, rename, delete variants
│   │   │   ├── comparator/        #   Side-by-side comparison
│   │   │   └── diff/              #   Visual diff between variants
│   │   ├── navigation/            # Project navigation
│   │   │   ├── page-tree/         #   Route structure sidebar
│   │   │   └── component-tree/    #   React hierarchy viewer
│   │   ├── commit/                # Change review and write-back
│   │   │   ├── diff-viewer/       #   Visual + code diff panels
│   │   │   └── flow/              #   Granular commit workflow
│   │   ├── ai-panel/              # AI assistant
│   │   │   ├── chat/              #   Conversational interface
│   │   │   ├── error-interceptor/ #   Build error → AI fix flow
│   │   │   ├── setup-wizard/      #   First-open project config
│   │   │   └── action-reviewer/   #   Approve/reject AI actions
│   │   ├── terminal/              # Embedded terminal
│   │   └── shared/                # Reusable UI primitives
│   ├── stores/                    # Zustand state management
│   │   ├── canvas-store.ts        #   Viewport, pages, selection
│   │   ├── project-store.ts       #   Config, routes, component graph
│   │   ├── editor-store.ts        #   Undo/redo, tools, staging
│   │   ├── variant-store.ts       #   Variant CRUD, promotion, diffing
│   │   └── ai-store.ts            #   Chat, action ledger, suggestions
│   ├── hooks/                     # React hooks
│   ├── lib/
│   │   ├── ipc/                   #   Type-safe Tauri IPC bridge
│   │   └── ai/                    #   AI client and subsystems
│   ├── types/                     # TypeScript type definitions
│   └── styles/                    # Global CSS + Tailwind
│
├── src-tauri/                     # Backend (Rust)
│   └── src/
│       ├── commands/              # Tauri command handlers
│       │   ├── project.rs         #   Open/close project
│       │   ├── ast.rs             #   Parse, edit, write-back
│       │   ├── rendering.rs       #   Dev server, page render
│       │   ├── variants.rs        #   Fork, merge, promote, diff
│       │   ├── ai_shell.rs        #   Sandboxed AI execution
│       │   ├── filesystem.rs      #   File watch, read
│       │   └── plugins.rs         #   Load/unload plugins
│       ├── services/              # Business logic
│       │   ├── ast/               #   SWC parser, transformer, printer
│       │   ├── mapping/           #   Bidirectional source ↔ canvas map
│       │   ├── rendering/         #   Dev server manager, instrumentation
│       │   ├── variants/          #   AST forking, structural sharing
│       │   ├── filesystem/        #   Watchers, atomic writes
│       │   ├── ai_shell/          #   Sandbox, ledger, revert manager
│       │   └── plugins/           #   Plugin registry and loader
│       ├── models/                # Rust domain models
│       └── utils/                 # Shared helpers
│
└── tests/                         # Test suites
    ├── unit/                      #   Component and store unit tests
    ├── integration/               #   IPC and service integration tests
    └── e2e/                       #   Full app end-to-end tests
```

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Desktop Shell | Tauri 2 (Rust) | ~5 MB bundle, native FS, built-in IPC, security sandbox |
| Frontend | React 19 + TypeScript | Mature ecosystem for complex UIs |
| Build | Vite 6 + SWC | Near-instant HMR |
| Canvas | Pixi.js 8 | WebGL-accelerated 60fps rendering |
| State | Zustand + Immer | Structural sharing for variant isolation |
| AST | SWC (Rust) | 20x faster than Babel, same language as backend |
| Styling | Tailwind CSS 4 | Consistent with Next.js ecosystem |
| Persistence | SQLite (rusqlite) | Embedded session/undo/variant storage |
| Testing | Vitest + Playwright | Fast unit tests + desktop E2E |

## Building for Production

```bash
npm run tauri:build
```

Produces platform-specific installers in `src-tauri/target/release/bundle/`:

- **macOS**: `.dmg` and `.app`
- **Windows**: `.msi` and `.exe`
- **Linux**: `.deb` and `.AppImage`

## Troubleshooting

**Rust compilation takes too long on first run**
This is normal — Tauri and its dependencies compile from source. Subsequent builds use incremental compilation and are much faster.

**`npm run tauri:dev` fails with missing system dependencies**
Review the platform-specific dependencies section above. On Linux, the WebKit and GTK dev libraries are required.

**Port 1420 already in use**
Another process is using the Vite dev port. Kill it or change the port in `vite.config.ts` and `src-tauri/tauri.conf.json`.

**Vite HMR not working inside Tauri window**
Make sure `TAURI_DEV_HOST` is set if you're running on a non-standard network config. The Vite config reads this automatically.
