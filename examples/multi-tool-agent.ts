import {
  AgentRunner,
  AnthropicProvider,
  ConsoleTraceSink,
  FileStore,
  FileTraceStore,
  TraceRecorder,
  ToolRegistry,
  fileReadTool,
  httpRequestTool,
  shellTool,
} from "../src/index";

const tools = new ToolRegistry();
tools.register(shellTool);
tools.register(httpRequestTool);
tools.register(fileReadTool);

const runner = new AgentRunner({
  llm: new AnthropicProvider(),
  tools,
  store: new FileStore(),
  trace: new TraceRecorder(new FileTraceStore(), [new ConsoleTraceSink()]),
  capabilities: {
    shell: true,
    network: true,
    filesystem: true,
  },
});

const task = await runner.run("Check https://example.com, read package.json, and summarize the project state.", {
  config: {
    allowedTools: ["httpRequest", "readFile", "shell"],
    capabilities: {
      shell: true,
      network: true,
      filesystem: true,
    },
  },
});

console.log(task.result);
