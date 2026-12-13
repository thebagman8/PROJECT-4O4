# PROJECT 404

**THE WORLD OF BUILDERS**

PROJECT 404 is an early, local-first product preview for a developer community and collaboration platform. It is built with React, TypeScript, and Vite, and uses the supplied PROJECT 404 logo and a custom dark, graphite-and-copper visual system.

## What works in this preview

- Responsive application shell with navigation, search, and a command palette (`Ctrl/Cmd + K`)
- Community feed with local publishing, likes, and saved posts
- Local project and community creation, discovery, and join/leave controls
- Monaco code editor with a large set of syntax definitions, project file tabs, language selection, and downloads
- Persistent personal task list
- One-to-one messaging with member search and live delivery when Supabase is configured
- English/Hebrew layout-direction toggle
- Browser-local preview persistence using `localStorage`; preview files and preview messages remain device-local
- Optional Supabase email/password sign-up, sign-in, password reset, and sign-out when configured
- Initial PostgreSQL schema and row-level security policies for profiles, projects, groups, posts, tasks, files, and comments
- Supabase-backed loading and creation of posts, projects, groups, and tasks; likes, saved posts, and group membership also use authenticated database writes
- Supabase-backed project file storage with debounced saves and live file updates for project members
- Supabase-backed direct messages with participant-only row-level security and Realtime updates

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`).

## Supabase account setup

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project's API settings. The anon/publishable key is intended for browser use; never put a `service_role` or secret key in a `VITE_` variable.
3. Apply every SQL migration in [`supabase/migrations`](./supabase/migrations/) in timestamp order. The second migration enables Realtime updates and upsert permissions for project files; the third creates private direct messages and enables their Realtime delivery.
4. Configure the Supabase Auth email confirmation and password-reset redirect allowlist for the URL where the app runs, and add `project404://auth/callback` for Tauri desktop deep links.

With both environment variables set, the app requires an authenticated session. Without them, it stays in local-preview mode. The database migrations enable row-level security and grant access only to authenticated users under their policies. After applying them, posts, likes, saved posts, projects, groups, tasks, group membership, selected project files, and direct messages use Supabase. Direct messages are readable only by their sender and recipient; users can search signed-in profiles to start a conversation. Message history currently loads the latest 500 messages, and live delivery depends on the Supabase Realtime publication. Personal preview workspace files and preview messages remain local to the current browser/device. File updates are delivered live to other open project workspaces, but simultaneous edits use last-write-wins; there is no conflict resolution, live cursors, or presence yet. Local-only data is isolated by signed-in account on each browser/device. The Tauri desktop email-link/deep-link flow is also not configured yet.

## Quality checks

```bash
npm run build
npm run lint
```

## Desktop application packages

The Tauri v2 desktop shell can produce Windows NSIS, macOS DMG, and Linux DEB/AppImage packages. Build the package for the current host platform after installing Node.js, the stable Rust toolchain, and that platform's Tauri prerequisites:

```bash
npm ci
npm run tauri:dev
```

Use the platform-specific bundle command:

```bash
npm run tauri:build:windows # Windows NSIS installer
npm run tauri:build:macos  # macOS DMG
npm run tauri:build:linux  # Linux DEB and AppImage
npm run tauri:build:linux:arm64 # Linux ARM64 DEB
```

The multi-platform GitHub Actions workflow builds Windows x64/ARM64, macOS Intel/Apple Silicon, and Linux x64/ARM64 packages on pull requests, pushes to `main`, and manual dispatch. A `v*` tag additionally publishes the artifacts as a GitHub Release. Configure repository Actions secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for release builds that should connect to Supabase; without them, the desktop app is built in local-preview mode. Packages are currently unsigned/not notarized, so operating systems may show installation or first-run warnings. Linux builds require WebKitGTK 4.1 and the other native dependencies installed by the workflow.

The desktop shell's Supabase network access is limited to `*.supabase.co`. Native confirmation and password-reset links use `project404://auth/callback`; add this URL to Supabase's redirect allowlist. Verify this flow against your Supabase project before distributing an account-enabled build.

## Design reference

The custom interface takes high-level inspiration from [apple-design](https://github.com/bowen31337/apple-design) materials and motion guidance. No third-party component implementation or runtime dependency from that repository is bundled.

## Current boundaries

This is an early product preview, not the complete PROJECT 404 platform. Supabase authentication and RLS-protected sync for core community data, selected project files, and one-to-one messages are available after the migrations are applied to a configured project. Messaging does not yet include group conversations, attachments, read receipts, or message editing/deletion. Conflict-safe realtime collaboration, code execution/debugging, language-server integrations, and connected AI providers are not implemented. Monaco provides editor syntax definitions; it does not install compilers or execute every programming language. AI agent cards and workspace collaboration controls are explicitly marked as previews or unavailable. Desktop package automation covers the listed targets, but code signing and notarization remain future work.

Build the larger platform in independently testable phases, starting with secure identity and server-backed project and community permissions before adding realtime, AI, and desktop integrations.
