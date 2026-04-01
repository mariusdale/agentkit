import "dotenv/config";

import {
  AgentRunner,
  ConsoleTraceSink,
  FileStore,
  FileTraceStore,
  TraceRecorder,
  ToolRegistry,
  createFileReadTool,
  createFileWriteTool,
  createHttpRequestTool,
  createProviderFromEnv,
  createShellTool,
} from "../src/index";

const tools = new ToolRegistry();
tools.register(
  createShellTool({
    allowedCwds: [process.cwd()],
  }),
);
tools.register(
  createFileReadTool({
    roots: [process.cwd()],
  }),
);
tools.register(
  createFileWriteTool({
    roots: [process.cwd()],
  }),
);
tools.register(
  createHttpRequestTool({
    allowHttp: true,
    allowPrivateHosts: true,
  }),
);

const provider = createProviderFromEnv();
const prompt =
  process.env.AGENTKIT_PROMPT ??
  "Read package.json and README.md in the current repo and summarize what this project does.";

const runner = new AgentRunner({
  llm: provider,
  tools,
  store: new FileStore(),
  trace: new TraceRecorder(new FileTraceStore(), [new ConsoleTraceSink()]),
  capabilities: {
    shell: true,
    filesystem: true,
    network: true,
  },
});

const task = await runner.run(prompt, {
  config: {
    allowedTools: ["shell", "readFile", "writeFile", "httpRequest"],
    capabilities: {
      shell: true,
      filesystem: true,
      network: true,
    },
  },
});

console.log("\nFinal result:\n");
console.log(task.result?.output ?? task.error?.message ?? "No output");
