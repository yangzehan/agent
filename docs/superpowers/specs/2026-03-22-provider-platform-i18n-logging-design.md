# Provider Platform, I18n, Session Binding, and Logging Design

Date: 2026-03-22

## Summary

This iteration upgrades the existing multi-instance Feishu dashboard into a platform-oriented provider console.

The project will keep the current TypeScript stack, but the architecture will be raised from "a dashboard with Feishu-specific pages" into "a provider platform with built-in plugins". The first built-in plugin remains Feishu, but the platform must now own internationalization, structured logging, Codex session binding, and route composition.

This iteration implements:

- a provider plugin contract for built-in providers
- a platform-managed provider registry
- a platform-managed instance binding model for Codex session reuse
- a Codex session catalog for selecting existing local Codex sessions
- a platform-level real-time logs workspace
- first-class internationalization with English and Simplified Chinese
- route and UI restructuring so provider pages follow platform conventions

This iteration does not implement:

- dynamic external provider loading from npm or remote packages
- provider sandboxing across separate processes
- RBAC / auth / multi-user tenancy
- database adoption

## Goals

- Make provider integration a platform concern rather than a Feishu-only code path.
- Keep Feishu working while establishing boundaries for future providers such as DingTalk.
- Let each provider instance bind to a specific Codex session id, or auto-create one on first use.
- Show human-readable Codex session choices in the UI.
- Add platform-level structured logs with real-time streaming and filtering.
- Add first-class i18n and a global language switcher in the application shell.
- Unify page structure and global styles so platform pages feel coherent.

## Non-Goals

- Hot-loading third-party plugins from outside the repository
- Full marketplace / plugin installation UX
- Token-level streaming in chat
- Centralized remote logging service

## Product Scope

### Top-Level Navigation

The application will expose three top-level routes:

- `Dashboard`
- `Providers`
- `Logs`

### Dashboard

The dashboard remains a card-based landing page.

Initial cards:

- `Providers`
- `Logs`

### Providers

The providers page renders cards from the platform provider registry.

Initial providers:

- `Feishu` as the first active built-in provider
- placeholders for future providers may be shown as `coming soon`

### Provider Workspace

Each provider workspace shows:

- provider metadata
- instance list
- instance search
- provider-scoped actions such as add instance

### Instance Workspace

Each provider instance page will be platform-shaped and split into stable sections:

- `Overview`
- `Configuration`
- `Bindings`
- `Operations`

The instance workspace will also expose dedicated child routes for:

- `Web Chat`
- `History`

The `Bindings` section is platform-owned and includes Codex session binding. It is not provider-specific configuration.

### Logs Workspace

The logs workspace is a platform-level real-time log viewer.

It includes:

- real-time log stream
- historical log loading
- keyword search
- level filtering
- scope filtering
- provider filtering
- instance filtering
- copyable log lines
- expandable metadata view

## User Flows

### Bind an Existing Codex Session

1. Open an instance workspace
2. Navigate to the `Bindings` section
3. Search the Codex session dropdown
4. Select a human-readable session option
5. Save changes
6. Receive a warning if the binding changed from one existing session id to another
7. Future web chat and provider-triggered chats continue with that session id

### Auto-Create a New Codex Session

1. Open an instance with no bound Codex session
2. Leave the binding option at `auto-create`
3. Send the first web or provider-originated message
4. The platform creates a new Codex session/thread
5. The resulting session id is persisted back into the instance bindings
6. Future messages continue with that persisted session id

### Inspect Platform Logs

1. Open the `Logs` page
2. Filter by level, provider, instance, or keyword
3. Watch runtime and Codex events stream in via SSE
4. Expand a log line to inspect structured metadata

### Switch Language

1. Use the language selector in the top-right of the app shell
2. The page re-renders immediately in the selected language
3. The preference is persisted locally

## Architecture

The system will be organized into four stable layers:

### 1. Platform Core

Platform-owned concerns:

- provider plugin contract
- provider registry
- platform routes and route metadata
- instance bindings
- Codex session catalog
- log bus and log persistence
- i18n resources and language state

This layer must not depend on Feishu-specific implementation details.

### 2. Built-In Provider Plugins

Each provider plugin implements the platform contract.

This iteration includes:

- `feishu`

Provider plugins own:

- provider metadata
- instance config schema
- provider defaults
- runtime implementation
- health checks
- provider history adapter
- provider event handling

### 3. Dashboard Shell

The React shell owns:

- layout
- navigation
- language selector
- consistent design tokens
- route composition

### 4. Observability and I18n

Observability and i18n are both platform services rather than page-specific helpers.

## Frontend Architecture

### Stack

- React
- TypeScript
- Vite
- React Router
- TanStack Query
- Tailwind CSS

### Routes

The frontend route map will be:

- `/`
- `/providers`
- `/providers/:providerId`
- `/providers/:providerId/:instanceId`
- `/providers/:providerId/:instanceId/chat`
- `/providers/:providerId/:instanceId/history`
- `/logs`

The current query-string tab pattern should be replaced by explicit subroutes for `chat` and `history`.

### App Shell

The app shell will include:

- platform brand area
- primary navigation
- language switcher
- route title support

### Internationalization

The frontend will use a platform i18n layer with:

- default language `en`
- supported language `zh-CN`
- local persistence of selected language
- resource dictionaries split by domain

Suggested resource namespaces:

- `common`
- `navigation`
- `dashboard`
- `providers`
- `instance`
- `chat`
- `history`
- `logs`

All new UI text must come from translation keys.

### UI Composition

Provider pages should consume platform components for:

- cards
- form sections
- field labels and help text
- action bars
- status badges
- filter bars
- empty states
- alerts

This keeps global styling consistent across dashboard, provider, instance, and logs pages.

### Instance Page UX

Each instance page will have:

- an overview header
- runtime status cards
- provider configuration section
- Codex execution section
- bindings section
- operations section
- child navigation for chat and history

The `Bindings` section will show:

- a searchable dropdown of Codex sessions
- an `auto-create new session` option
- the current binding mode (`unbound`, `auto`, `manual`)
- a warning when the user changes the bound session id

### Web Chat UX

The web chat page will show:

- current provider and instance
- current bound Codex session label
- current bridge conversation state

If no Codex session is bound yet, the first successful chat turn auto-creates and persists the binding.

## Backend Architecture

### Stack

- Fastify
- TypeScript
- Zod
- local JSON / JSONL persistence

### Platform Core Services

The backend will gain platform-owned services:

- provider registry service
- Codex session catalog service
- instance binding service
- platform log service

### Provider Plugin Contract

The platform will first support built-in provider plugins registered in code.

Each provider plugin must define:

- `providerId`
- `displayName`
- `status`
- `capabilities`
- `instanceConfigSchema`
- `instanceUiSchema` or equivalent platform-renderable field schema
- `createDefaultInstanceConfig()`
- `validateInstanceConfig()`
- `startInstance()`
- `stopInstance()`
- `checkInstance()`
- `getInstanceStatus()`
- `listHistory()`
- `handleIncomingEvent()`

The platform should avoid direct provider-specific conditionals in generic routes and services.

### Data Model

#### ProviderDefinition

ProviderDefinition is runtime-registered, not user-persisted.

Suggested fields:

- `id`
- `displayName`
- `description`
- `status`
- `capabilities`
- `instanceConfigSchema`
- `instanceUiSchema`

#### ProviderInstance

ProviderInstance remains the persisted unit created by the user.

Suggested fields:

- `id`
- `providerId`
- `name`
- `enabled`
- `retentionDays`
- `config`
- `runtime`
- `bindings`
- `createdAt`
- `updatedAt`

#### InstanceBindings

Platform-owned fields:

- `codexSessionId: string | null`
- `codexSessionLabel: string | null`
- `bindingUpdatedAt: string | null`
- `bindingSource: "manual" | "auto" | null`

These bindings must not live inside provider-specific config.

#### ConversationSession

ConversationSession continues to model bridge-level chat continuity:

- `id`
- `instanceId`
- `channel`
- `sessionKey`
- `chatType`
- `chatId`
- `userId`
- `codexThreadId`
- `updatedAt`

The `codexThreadId` should follow the currently bound session/thread semantics.

#### CodexSessionCatalogItem

This model is returned by the session catalog API for dropdown rendering.

Fields:

- `id`
- `title`
- `summary`
- `label`
- `updatedAt`
- `source`

Label generation order:

1. `summary`
2. `title`
3. truncated first user message
4. `Session <short-id>`

#### LogRecord

All platform and provider logs will use a shared structure:

- `id`
- `timestamp`
- `level`
- `scope`
- `providerId`
- `instanceId`
- `sessionId`
- `event`
- `message`
- `metadata`

### Codex Session Discovery

The platform will read locally persisted Codex session metadata instead of driving the interactive `codex resume` picker.

Potential local sources include persisted Codex session files and history artifacts under the local Codex home.

The session catalog service will:

- discover candidate sessions
- derive a readable label
- sort by recent activity
- expose a stable API for the UI

### Chat Binding Semantics

Binding rules:

- If `bindings.codexSessionId` is present, chats resume that session id.
- If it is absent, the first successful Codex turn creates one and persists it.
- If the user manually changes the binding, future chats continue on the new binding.
- Changing the binding must not rewrite prior message history.
- The UI must warn that context may differ after switching the binding.

### Logging Architecture

The platform will add a structured log bus with four outputs:

- console output
- JSONL persistence
- in-memory ring buffer
- SSE broadcaster

This supports:

- historical log queries
- refresh-safe loading
- real-time streaming to the browser

Initial log scopes:

- `platform`
- `provider-runtime`
- `provider-event`
- `chat`
- `codex`
- `history`

Minimum log events:

- instance created / updated / deleted
- instance started / stopped / checked
- provider connection state changes
- incoming provider messages
- outgoing provider replies
- Codex turn started
- Codex turn completed
- Codex retries
- binding changes
- failures and warnings

### Persistence

Persistence remains file-based in this iteration.

New persisted concerns:

- instance `bindings`
- structured platform logs

The migration layer must backfill missing `bindings` for existing instances.

## API Design

### Platform and Provider APIs

- `GET /api/dashboard`
- `GET /api/providers`
- `GET /api/providers/:providerId`
- `GET /api/providers/:providerId/instances`
- `POST /api/providers/:providerId/instances`
- `GET /api/providers/:providerId/instances/:instanceId`
- `PATCH /api/providers/:providerId/instances/:instanceId`
- `POST /api/providers/:providerId/instances/:instanceId/start`
- `POST /api/providers/:providerId/instances/:instanceId/stop`
- `POST /api/providers/:providerId/instances/:instanceId/check`
- `POST /api/providers/:providerId/instances/:instanceId/duplicate`
- `DELETE /api/providers/:providerId/instances/:instanceId`

### Binding APIs

- `GET /api/codex/sessions`
- `GET /api/providers/:providerId/instances/:instanceId/bindings`
- `PATCH /api/providers/:providerId/instances/:instanceId/bindings`

### Chat APIs

- `GET /api/providers/:providerId/instances/:instanceId/chat`
- `POST /api/providers/:providerId/instances/:instanceId/chat`
- `DELETE /api/providers/:providerId/instances/:instanceId/chat`

### History APIs

- `GET /api/providers/:providerId/instances/:instanceId/history`

### Logs APIs

- `GET /api/logs`
- `GET /api/logs/stream`

Log query params should support:

- `q`
- `level`
- `scope`
- `providerId`
- `instanceId`

## Error Handling

- Invalid provider ids return structured 404 responses.
- Invalid instance configs return structured validation errors.
- Binding changes that reference unknown Codex sessions return validation errors unless the chosen option is explicit auto-create.
- SSE failures should not crash the log service.
- If Codex session discovery fails, the UI should show a recoverable error state while preserving the manual auto-create option.

## Migration Strategy

This iteration requires a compatibility migration.

Steps:

1. Extend existing instance persistence to include `bindings`
2. Backfill old instances with empty bindings
3. Keep Feishu behavior working while routes and registry move behind platform abstractions
4. Preserve existing history and conversation stores

## Testing Strategy

### Frontend

- i18n language switch rendering tests
- instance binding interaction tests
- logs filtering tests
- logs real-time append tests
- route tests for new chat/history child routes

### Backend

- provider registry contract tests
- Codex session catalog parsing tests
- binding persistence tests
- migration tests for old instances
- log service query and streaming tests
- Feishu plugin regression tests through the new plugin boundary

### Integration

- existing Feishu instances still load after migration
- instance start/stop/check still work through provider routes
- first chat with no binding persists a new Codex session id
- changing bindings redirects future chat continuity without mutating old history
- logs page receives runtime and Codex events

## Risks and Tradeoffs

- A plugin contract added too early can become over-designed. To avoid this, the first iteration should target built-in plugins only.
- Codex local session discovery depends on local persisted artifacts, so the parsing layer must be defensive and tolerant of missing fields.
- Moving from query-string tabs to route-based child pages will touch tests and navigation patterns.
- Adding i18n broadly will surface many existing hard-coded strings and requires disciplined cleanup.

## Success Criteria

- The UI can switch between English and Simplified Chinese from the app shell.
- Provider pages are rendered from a platform registry rather than Feishu-specific top-level routing assumptions.
- Each provider instance can bind to a readable Codex session option or auto-create one on first use.
- A warning is shown before users save a changed Codex binding over an existing one.
- The platform exposes a live logs page with filters and historical loading.
- Existing Feishu functionality continues to operate after the refactor.
