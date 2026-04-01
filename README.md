# agentkit

`agentkit` is a lightweight, opinionated TypeScript SDK for building reliable LLM-powered agents without handing your whole application over to a framework.

It gives you:

- A library-first `AgentRunner` with resumable task execution
- Typed tool registration with Zod validation
- Durable-lite persistence through `TaskStore`
- Append-only execution traces for debugging and replay
- Provider adapters for Anthropic, OpenAI, Grok/xAI, Gemini, Ollama, and other OpenAI-compatible endpoints
- Safer built-in file, shell, and HTTP tools with allowlist-oriented configuration
- A thin Hono HTTP adapter when you want service-style access

## Install

```bash
pnpm add agentkit zod
```

Built-in provider adapters:

```bash
pnpm add @anthropic-ai/sdk openai dotenv
```

## Quickstart

```ts
import {
  AgentRunner,
  MemoryStore,
  MemoryTraceStore,
  OpenAIProvider,
  ToolRegistry,
  TraceRecorder,
  createShellTool,
} from "agentkit";

const tools = new ToolRegistry();
tools.register(
  createShellTool({
    allowedCwds: [process.cwd()],
    allowedCommands: ["pwd", "ls"],
  }),
);

const runner = new AgentRunner({
  llm: new OpenAIProvider({
    model: "gpt-4o-mini",
  }),
  tools,
  store: new MemoryStore(),
  trace: new TraceRecorder(new MemoryTraceStore()),
  capabilities: {
    shell: true,
  },
});

const task = await runner.run("Print the current directory", {
  config: {
    allowedTools: ["shell"],
    capabilities: {
      shell: true,
    },
  },
});

console.log(task.result?.output);
```

## Core Concepts

### `AgentRunner`

`AgentRunner` owns the task lifecycle:

- `createTask()` stores a task and its initial state
- `runTask()` advances a stored task
- `run()` is the convenience one-shot
- `approve()` and `reject()` control approval-gated tool execution
- `cancel()` stops an in-flight task safely
- `resume()` continues failed or restored tasks

### `TaskStore`

`TaskStore` is the durable-lite persistence boundary. It owns:

- task metadata and status
- conversation state and memory
- pending approvals
- checkpoints for replay and restore

Built-in implementations:

- `MemoryStore`
- `FileStore`

### Trace

Tracing is append-only and separate from the task store:

- `MemoryTraceStore`
- `FileTraceStore`
- `TraceRecorder`
- `ConsoleTraceSink`

### Tools

Tools are regular functions wrapped with metadata:

- Zod input schema
- description for the LLM
- explicit permissions
- typed output

Built-in tools in v0.1:

- `shell`
- `httpRequest`
- `readFile`
- `writeFile`

You can also create safer variants with:

- `createShellTool({ allowedCwds, allowedCommands })`
- `createFileReadTool({ roots })`
- `createFileWriteTool({ roots })`
- `createHttpRequestTool({ allowedHosts })`

## Provider Compatibility

First-class adapters:

- `AnthropicProvider`
- `OpenAIProvider`
- `XAIProvider`
- `GeminiProvider`
- `OllamaProvider`
- `OpenAICompatibleProvider`

If you want a single environment-driven setup, use:

```ts
import { createProviderFromEnv } from "agentkit";
```

Supported values for `AGENTKIT_PROVIDER`:

- `anthropic`
- `openai`
- `xai`
- `gemini`
- `ollama`
- `compatible`

`compatible` lets you target any OpenAI-compatible endpoint by setting `AGENTKIT_BASE_URL`, `AGENTKIT_API_KEY`, and `AGENTKIT_MODEL`.

## Easy Local Testing

1. Copy `.env.example` to `.env`
2. Set `AGENTKIT_PROVIDER`
3. Fill in the matching API key or use `ollama`
4. Run:

```bash
pnpm install
pnpm playground
```

For local open-source testing with Ollama:

```bash
ollama pull llama3.2
cp .env.example .env
# set AGENTKIT_PROVIDER=ollama
pnpm playground
```

Dangerous tools are disabled unless both of these are true:

1. The runner enables the capability
2. The task config enables the same capability

## HTTP API

The `agentkit/api` export exposes a Hono app factory:

```ts
import { createApiApp } from "agentkit/api";
```

Endpoints:

- `POST /tasks`
- `GET /tasks`
- `GET /tasks/:id`
- `POST /tasks/:id/approve`
- `POST /tasks/:id/reject`
- `POST /tasks/:id/cancel`
- `POST /tasks/:id/resume`
- `GET /tasks/:id/trace`
- `GET /tasks/:id/checkpoints`
- `POST /tasks/:id/restore/:checkpointId`
- `GET /tools`
- `GET /health`

`POST /tasks` returns `202 Accepted` and starts execution in-process.

## Examples

- [simple-agent.ts](./examples/simple-agent.ts)
- [multi-tool-agent.ts](./examples/multi-tool-agent.ts)
- [devassemble-agent.ts](./examples/devassemble-agent.ts)
- [playground.ts](./examples/playground.ts)

## Development

```bash
pnpm install
pnpm lint
pnpm test:run
pnpm build
```

## Design Boundaries

`agentkit` intentionally does not try to be:

- a distributed job queue
- a multi-worker orchestration runtime
- a framework that owns your app structure
- a streaming-first UI transport

It is a reliable SDK core you can embed where you need it.
