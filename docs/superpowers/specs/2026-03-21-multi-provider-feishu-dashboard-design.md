# Multi-Provider Dashboard Design

Date: 2026-03-21

## Summary

This project will be upgraded from a single-page Feishu setup wizard into a TypeScript dashboard application with a provider-oriented information architecture.

This iteration implements:

- a dashboard home page
- a providers page
- a Feishu provider page with multi-instance management
- instance-level configuration editing
- instance-level web chat
- Feishu conversation history retained for 4 days
- multiple Feishu instances running concurrently in one backend process

This iteration does not implement a generic provider plugin system, but the architecture must leave clear boundaries so a plugin model can be added later without another full rewrite.

## Goals

- Replace the current single-instance setup flow with a dashboard experience.
- Support multiple independent Feishu bot instances.
- Let multiple Feishu instances stay connected at the same time.
- Make each instance fully isolated in configuration, runtime state, Codex thread state, and history.
- Keep the UI provider-oriented so additional providers such as DingTalk can be added later.
- Migrate the codebase to mainstream TypeScript frameworks.

## Non-Goals

- A full provider plugin system in this iteration
- Real-time token streaming in web chat
- Pulling arbitrary historical messages directly from Feishu beyond the bridge-managed records
- Database adoption in this iteration
- Implementing providers other than Feishu in this iteration

## Product Scope

### Top-Level Navigation

The application will expose two top-level routes:

- `Dashboard`
- `Providers`

### Dashboard

The dashboard is a simple card-based landing page.

Initial behavior:

- show one card: `Providers`
- clicking the card navigates to the providers page

No heavy overview analytics are required in this iteration.

### Providers

The providers page shows a card grid.

Initial cards:

- `Feishu` as the only functional provider
- future provider placeholders such as DingTalk in a disabled or coming-soon state

Selecting the Feishu card navigates to the Feishu provider workspace.

### Feishu Provider Workspace

The Feishu provider workspace is the operational entry point for all Feishu instances.

It includes:

- instance list
- add instance action
- instance search/filter
- per-instance status indicators
- per-instance actions

Each Feishu instance exposes these actions:

- view details
- edit configuration
- start
- stop
- run checks
- open instance web chat
- view Feishu history
- duplicate
- delete

Duplication copies configuration only.

It does not copy:

- runtime connection state
- Codex thread state
- web chat transcript
- Feishu history

### Feishu Instance Workspace

Each Feishu instance has a dedicated workspace page.

It contains:

- Feishu configuration form
- Codex configuration form
- runtime status
- health checks
- save action
- start/stop action
- duplicate action
- tabs for `Web Chat` and `Feishu History`

The `Web Chat` tab reloads the most recent instance-scoped web chat session for continuity.

The `Feishu History` tab is separate and only shows bridge-managed Feishu conversations for that instance.

## User Flows

### First-Time User

1. Open dashboard
2. Click `Providers`
3. Click `Feishu`
4. Add first instance
5. Fill instance configuration
6. Save
7. Start instance
8. Run checks
9. Use web chat or Feishu group chat

### Existing User

1. Open dashboard
2. Navigate to `Providers`
3. Open `Feishu`
4. Manage existing instances

### Duplicate Instance

1. Open Feishu provider page or instance page
2. Click `Duplicate`
3. Create a copied instance with a new id and default name suffix
4. Adjust fields such as app credentials or Codex workspace
5. Save and optionally start

### Runtime Lifecycle

- `Start` persists `enabled = true` and starts the runtime immediately.
- `Stop` persists `enabled = false` and stops the runtime immediately.
- On process boot, all instances with `enabled = true` auto-start.
- Runtime connection state such as `connected` is derived and not persisted as desired state.

This keeps persisted intent and operator actions aligned.

## Technology Stack

### Frontend

- React
- TypeScript
- Vite
- React Router
- TanStack Query
- Tailwind CSS

### Backend

- Fastify
- TypeScript
- Zod

### Storage

- local JSON / JSONL files

### Runtime

- long-running Node process
- in-process management of multiple Feishu runtimes

## Frontend Architecture

## Routing

- `/`
- `/providers`
- `/providers/feishu`
- `/providers/feishu/:instanceId`

## Frontend Page Responsibilities

### `/`

- render dashboard cards
- navigate to providers

### `/providers`

- fetch provider summaries
- render provider cards

### `/providers/feishu`

- fetch Feishu provider summary
- fetch Feishu instance list
- create instance
- filter/search instances
- trigger instance actions

### `/providers/feishu/:instanceId`

- fetch instance detail
- edit configuration
- show runtime status
- invoke checks
- run instance-scoped web chat
- reload the most recent instance-scoped web chat transcript
- browse instance-scoped Feishu history

## Backend Architecture

The current single-file orchestration model will be split into explicit boundaries.

### Provider Registry

Defines built-in providers and their UI/runtime metadata.

This iteration only includes:

- `feishu`

### Instance Repository

Persists provider instances.

Each instance stores:

- identity
- provider type
- display name
- enabled flag
- provider config
- Codex config
- retention policy
- timestamps

Here `enabled` means desired persisted run state, not just current process state.

### Runtime Manager

Owns runtime lifecycle for all instances.

Responsibilities:

- start enabled instances on boot
- start a single instance on demand
- stop a single instance on demand
- report runtime state
- isolate runtime failures between instances

### Feishu Instance Runtime

Each Feishu instance has its own runtime object containing:

- Feishu API client
- long connection client
- runtime status
- event handling pipeline

Each runtime must be independent from every other runtime.

### Conversation Repository

Stores instance-scoped sessions and message history.

Responsibilities:

- track active session thread ids
- persist bridge-generated Feishu history
- persist instance-level web chat history
- prune expired data

## Data Model

### Provider Instance

Required fields:

- `id`
- `provider`
- `name`
- `enabled`
- `retentionDays`
- `createdAt`
- `updatedAt`

Feishu-specific config:

- `appId`
- `appSecret`
- `verificationToken`
- `encryptKey`
- `botOpenId`
- `botName`
- `apiBase`
- `requireMentionInGroup`

Codex-specific config:

- `bin`
- `workdir`
- `model`
- `sandbox`
- `approvalPolicy`
- `skipGitCheck`
- `extraArgs`
- `promptPrefix`

### Runtime State

Per instance:

- `connected`
- `enabled`
- `lastStartAt`
- `lastEventAt`
- `lastError`
- `queuedSessions`

`connected` means observed live runtime state.

### Conversation Session

Required fields:

- `id`
- `instanceId`
- `channel`
- `sessionKey`
- `chatType`
- `chatId`
- `userId`
- `codexThreadId`
- `updatedAt`

### Message Record

Required fields:

- `id`
- `instanceId`
- `sessionId`
- `source`
- `role`
- `text`
- `timestamp`
- `metadata`

`source` must distinguish at least:

- `feishu`
- `web-chat`
- `system`

## Session Isolation Rules

Session keys must include the instance id.

Feishu session key format:

- p2p: `instanceId:p2p:chatId`
- group: `instanceId:group:chatId:senderOpenId`

Web chat session keys must also be instance-scoped.

This prevents:

- cross-instance context leakage
- cross-user group leakage
- cross-channel thread reuse

## Persistence Layout

The current single global runtime config file will be replaced by instance-oriented storage.

Planned files:

- `.data/app-config.json`
- `.data/instances.json`
- `.data/sessions.json`
- `.data/messages.jsonl` or provider/instance-partitioned equivalents

Exact file partitioning may vary during implementation, but the storage model must preserve:

- instance isolation
- efficient 4-day pruning
- simple local inspection/debugging

## Feishu History Retention

Feishu history shown in the UI means bridge-managed history for that instance.

It includes:

- incoming Feishu prompts processed by the bridge
- Codex replies forwarded by the bridge
- session grouping metadata

Retention requirement:

- keep 4 days of data
- prune older records automatically

For implementation simplicity, the same 4-day retention window may be applied to persisted instance web chat records as well.

Pruning may run:

- on startup
- after writes
- during reads

Implementation may choose one or combine multiple triggers.

## API Design

### Dashboard / Providers

- `GET /api/dashboard`
- `GET /api/providers`

### Feishu Instances

- `GET /api/providers/feishu/instances`
- `POST /api/providers/feishu/instances`
- `GET /api/providers/feishu/instances/:id`
- `PATCH /api/providers/feishu/instances/:id`
- `DELETE /api/providers/feishu/instances/:id`
- `POST /api/providers/feishu/instances/:id/duplicate`

### Runtime Actions

- `POST /api/providers/feishu/instances/:id/start`
- `POST /api/providers/feishu/instances/:id/stop`
- `POST /api/providers/feishu/instances/:id/check`

### Chat / History

- `POST /api/providers/feishu/instances/:id/chat`
- `GET /api/providers/feishu/instances/:id/chat`
- `POST /api/providers/feishu/instances/:id/chat/reset`
- `GET /api/providers/feishu/instances/:id/history`

`GET /api/providers/feishu/instances/:id/chat` returns the most recent instance-scoped web chat transcript and session metadata needed to restore the tab after refresh.

`GET /api/providers/feishu/instances/:id/history` returns Feishu conversation history only.

### Event Ingress

Feishu long-connection events do not need public webhook routing for the main path.

If webhook compatibility is retained later, event routing must resolve the correct instance before processing.

## Migration Strategy

Existing single-instance users must not lose their working setup.

On first boot after migration:

- detect legacy single-instance config
- create one default Feishu instance from legacy values
- preserve Codex configuration
- do not migrate old conversation/session/thread history
- reset runtime and conversation state cleanly after migration

The migrated instance should have a default display name such as `Default Feishu`.

Migration guarantees configuration survival, not thread continuity.

## Error Handling

- instance runtime failures must not stop other instances
- starting one broken instance must not break the provider page
- transient Codex fetch/network failures keep the existing one-retry policy
- validation errors must be returned with structured payloads suitable for form display
- deleting a running instance must require explicit confirmation and stop runtime first

## Minimum Check Scope

`Run checks` for a Feishu instance must include:

- Codex binary/version check for that instance config
- Codex workdir existence check
- Feishu tenant token acquisition check
- if the instance runtime is already started, current long-connection status in the response

## Testing Expectations

Implementation planning must include tests for:

- instance creation and editing
- instance duplication
- runtime start/stop isolation
- multi-instance Feishu routing
- session isolation
- history retention pruning
- legacy config migration
- instance-scoped web chat

## Risks

- refactoring from global config to per-instance config touches nearly every current backend file
- multiple concurrent Feishu long connections require careful lifecycle management
- migration from current storage format can easily regress existing users if not tested
- front-end rewrite is substantial because the current UI is a single non-routed page

## Recommended Delivery Shape

Implementation should be staged, but the resulting product in this iteration should feel complete:

1. new data model and storage
2. instance runtime manager and Feishu instance runtimes
3. provider/instance APIs
4. routed React dashboard
5. instance-level chat/history flows
6. migration and regression coverage

## Open Decisions Already Resolved

- top-level navigation is `Dashboard` and `Providers`
- dashboard initially contains a `Providers` card only
- providers page contains a functional Feishu card
- Feishu supports multiple instances
- all Feishu instances can run concurrently in one process
- each instance has independent Codex settings
- each instance has independent web chat
- Feishu history retention is 4 days
- use TypeScript and mainstream frameworks
- choose React + Vite on the frontend
- choose Fastify on the backend
- do not build the provider plugin system in this iteration
