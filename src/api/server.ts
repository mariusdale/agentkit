import { serve } from "@hono/node-server";

import { createApiApp } from "./routes";
import { AgentRunner } from "../core/runner";
import { createProviderFromEnv } from "../llm/from-env";
import { FileStore } from "../store/file-store";
import { fileReadTool } from "../tools/builtin/file-read";
import { fileWriteTool } from "../tools/builtin/file-write";
import { httpRequestTool } from "../tools/builtin/http-request";
import { shellTool } from "../tools/builtin/shell";
import { ToolRegistry } from "../tools/registry";
import { ConsoleTraceSink } from "../trace/console-sink";
import { TraceRecorder } from "../trace/recorder";
import { FileTraceStore } from "../trace/store";

const tools = new ToolRegistry();
tools.register(shellTool);
tools.register(httpRequestTool);
tools.register(fileReadTool);
tools.register(fileWriteTool);

const runner = new AgentRunner({
  llm: createProviderFromEnv(),
  tools,
  store: new FileStore(),
  trace: new TraceRecorder(new FileTraceStore(), [new ConsoleTraceSink()]),
  capabilities: {
    shell: false,
    network: false,
    filesystem: false,
  },
});

const app = createApiApp({ runner });
const port = Number(process.env.PORT ?? "3000");

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`agentkit API listening on http://localhost:${info.port}`);
  },
);
