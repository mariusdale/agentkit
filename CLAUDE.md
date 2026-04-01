# agentkit

Lightweight TypeScript SDK for building reliable LLM agents.

## Architecture
- `src/core/runner.ts` — Main execution loop
- `src/store/` — Task and checkpoint persistence
- `src/trace/` — Append-only trace storage plus console sink
- `src/tools/` — Tool registration, validation, execution
- `src/llm/` — Provider abstraction with Anthropic first
- `src/api/` — REST API via Hono

## Commands
- `pnpm build`
- `pnpm test`
- `pnpm test:run`
- `pnpm lint`
- `pnpm serve`

## Conventions
- Strict TypeScript, no raw `any` in public exports
- Zod for runtime validation
- Structured task failure states, not raw thrown errors
- Tool permissions and task capability gates both apply
- Trace every LLM call, tool call, checkpoint, and approval transition

## Status
Phase complete: v0.1 foundation, persistence, trace, tools, runner, API, examples, and docs.
