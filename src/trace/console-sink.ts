import pc from "picocolors";

import type { TaskTrace, TraceEntry, TraceEventType } from "../types/trace";
import type { TraceSink } from "./recorder";

function iconFor(type: TraceEventType): string {
  switch (type) {
    case "task_created":
    case "task_start":
    case "task_complete":
      return "●";
    case "task_cancelled":
      return "◌";
    case "llm_request":
    case "llm_response":
      return "◐";
    case "tool_call":
    case "tool_result":
      return "◆";
    case "approval_requested":
    case "approval_granted":
    case "approval_rejected":
      return "◼";
    case "task_fail":
    case "error":
      return "▲";
    case "checkpoint_restore":
    case "state_checkpoint":
      return "■";
    default:
      return "•";
  }
}

function colorize(type: TraceEventType, value: string): string {
  switch (type) {
    case "task_created":
    case "task_start":
    case "task_complete":
      return pc.green(value);
    case "task_cancelled":
      return pc.magenta(value);
    case "llm_request":
    case "llm_response":
      return pc.blue(value);
    case "tool_call":
    case "tool_result":
      return pc.yellow(value);
    case "approval_requested":
    case "approval_granted":
    case "approval_rejected":
      return pc.magenta(value);
    case "task_fail":
    case "error":
      return pc.red(value);
    default:
      return pc.cyan(value);
  }
}

function formatLine(entry: TraceEntry): string {
  const time = new Date(entry.timestamp).toISOString().split("T")[1]?.replace("Z", "") ?? "";
  const details = JSON.stringify(entry.data);
  return `[${time}] ${colorize(entry.type, `${iconFor(entry.type)} ${entry.type.padEnd(18)}`)} ${details}`;
}

function formatSummary(trace: TaskTrace): string {
  return colorize(
    "state_checkpoint",
    `Total: ${trace.totalDurationMs}ms | Tokens: ${trace.totalTokens.input} in / ${trace.totalTokens.output} out | Tool calls: ${trace.totalToolCalls}`,
  );
}

export class ConsoleTraceSink implements TraceSink {
  public async onEntry(entry: TraceEntry, trace: TaskTrace): Promise<void> {
    // Keep output human-readable while leaving the trace store as the source of truth.
    console.log(formatLine(entry));
    if (entry.type === "task_complete" || entry.type === "task_fail" || entry.type === "task_cancelled") {
      console.log(formatSummary(trace));
    }
  }
}
