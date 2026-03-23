# Repository Guidelines

## Project Structure & Module Organization
This repo is a TypeScript monorepo-style app with a React client and Fastify server. Frontend code lives in `client/src`: `app/` holds app wiring, `pages/` contains route-level screens, `components/` contains reusable UI, and `lib/` contains shared client helpers. Backend code lives in `server/src`: `routes/` exposes HTTP endpoints, `services/` coordinates business logic, `repositories/` manages local JSON-backed storage, `providers/feishu/` contains the Feishu integration, and `runtime/` plus `platform/` contain runtime and platform services. Server tests are in `server/test`; client tests are colocated under `client/src/**/__tests__`.

## Build, Test, and Development Commands
Use `npm install` to install dependencies. `npm run dev` starts the Fastify app with the Vite-served client on `http://127.0.0.1:3000`. For split workflows, use `npm run dev:server` for the API process and `npm run dev:client` for the frontend dev server. `npm run lint` runs TypeScript checks with `tsc --noEmit`. `npm test` or `npm run test:vitest` runs the Vitest suite. `npm run build` type-checks and builds the client bundle for production use with `npm start`.

## Coding Style & Naming Conventions
Follow the existing TypeScript style: 2-space indentation, double quotes, semicolons omitted, and trailing commas where the formatter leaves them. Use `PascalCase` for React components and exported types, `camelCase` for functions and variables, and `kebab-case` only for non-code file names when already established. Keep files focused: route handlers in `server/src/routes`, stateful services in `server/src/services`, and reusable UI in `client/src/components`.

## Testing Guidelines
Write tests with Vitest; use Testing Library for React UI behavior. Name tests `*.test.ts` or `*.test.tsx`. Prefer colocated client tests in `__tests__` folders and keep server tests in `server/test` grouped by feature, for example `server/test/feishu-routes.test.ts`. Add or update tests for each behavior change; there is no enforced coverage gate, so reviewers will expect meaningful regression coverage.

## Commit & Pull Request Guidelines
Git history is minimal and currently uses short imperative subjects, for example `Initial commit`. Keep commit messages concise, imperative, and scoped to one change. Pull requests should include a brief summary, test evidence (`npm test`, `npm run lint`, `npm run build` as applicable), linked issues when relevant, and screenshots or short recordings for UI changes.

## Configuration & Agent Notes
Copy `.env.example` to `.env` for local configuration. Runtime data is written under `.data/`; avoid committing generated state. For browser automation in this repository, prefer the `playwright-cli` skill unless a more specialized tool is clearly better for the task.
