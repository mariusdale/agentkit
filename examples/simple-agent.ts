import {
  AgentRunner,
  AnthropicProvider,
  ConsoleTraceSink,
  FileStore,
  TraceRecorder,
  FileTraceStore,
  ToolRegistry,
  fileReadTool,
  shellTool,
} from "../src/index";

const tools = new ToolRegistry();
tools.register(shellTool);
tools.register(fileReadTool);

const runner = new AgentRunner({
  llm: new AnthropicProvider(),
  tools,
  store: new FileStore(),
  trace: new TraceRecorder(new FileTraceStore(), [new ConsoleTraceSink()]),
  capabilities: {
    shell: true,
    filesystem: true,
  },
});

const task = await runner.run("List the files in the current working directory and summarize them.", {
  config: {
    allowedTools: ["shell", "readFile"],
    capabilities: {
      shell: true,
      filesystem: true,
    },
  },
});

console.log(task.result);
