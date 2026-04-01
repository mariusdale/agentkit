import { vi } from "vitest";

import { ConsoleTraceSink } from "../src/trace/console-sink";
import { TraceRecorder } from "../src/trace/recorder";
import { MemoryTraceStore } from "../src/trace/store";

describe("TraceRecorder", () => {
  it("aggregates token and tool totals correctly", async () => {
    const recorder = new TraceRecorder(new MemoryTraceStore());

    await recorder.log({
      taskId: "task_trace",
      type: "task_start",
      iteration: 0,
      data: {},
    });
    await recorder.log({
      taskId: "task_trace",
      type: "llm_response",
      iteration: 0,
      data: {
        inputTokens: 100,
        outputTokens: 20,
      },
    });
    await recorder.log({
      taskId: "task_trace",
      type: "tool_call",
      iteration: 0,
      data: {
        toolName: "echo",
      },
    });

    const trace = await recorder.getTrace("task_trace");
    expect(trace.totalTokens.input).toBe(100);
    expect(trace.totalTokens.output).toBe(20);
    expect(trace.totalToolCalls).toBe(1);
  });

  it("pretty-prints trace entries without throwing", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const recorder = new TraceRecorder(new MemoryTraceStore(), [new ConsoleTraceSink()]);

    await recorder.log({
      taskId: "task_console",
      type: "task_complete",
      iteration: 0,
      data: {
        output: "done",
      },
    });

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });
});
