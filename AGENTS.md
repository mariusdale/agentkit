# agentkit

Lightweight TypeScript SDK for building reliable LLM agents.

## Architecture
- `src/core/runner.ts` — Main task loop, approvals, checkpointing, and resume flow
- `src/store/` — `TaskStore` plus memory/file-backed persistence
- `src/trace/` — Append-only trace store and optional live sinks
- `src/tools/` — Tool definitions, schema validation, permission gates, built-ins
- `src/llm/` — Provider abstraction with Anthropic first and a mock provider for tests
- `src/api/` — Thin Hono API adapter over the same runner

## Commands
- `pnpm lint`
- `pnpm test:run`
- `pnpm build`
- `pnpm serve`

## Conventions
- Keep the public API small and library-first.
- Prefer typed results and structured task failure states over thrown raw errors.
- Checkpoint after initialization, tool execution, approval pauses, restores, and terminal states.
- Dangerous capabilities must be enabled at both the runner and task levels.
