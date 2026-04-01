# agentkit

`agentkit` is a lightweight, opinionated TypeScript SDK for building reliable LLM-powered agents without handing your whole application over to a framework.

It gives you:

- A library-first `AgentRunner` with resumable task execution
- Typed tool registration with Zod validation
- Durable-lite persistence through `TaskStore`
- Append-only execution traces for debugging and replay
- A thin Hono HTTP adapter when you want service-style access

## Install

```bash
pnpm add agentkit zod
```

For Anthropic-backed agents:

```bash
pnpm add @anthropic-ai/sdk
```

## Quickstart

```ts
import {
  AgentRunner,
  AnthropicProvider,
  MemoryStore,
  MemoryTraceStore,
  ToolRegistry,
  TraceRecorder,
  shellTool,
} from "agentkit";

const tools = new ToolRegistry();
tools.register(shellTool);

const runner = new AgentRunner({
  llm: new AnthropicProvider(),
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
