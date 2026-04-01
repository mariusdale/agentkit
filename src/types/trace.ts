import type { JsonObject } from "./json";

export type TraceEventType =
  | "task_created"
  | "task_start"
  | "task_complete"
  | "task_cancelled"
  | "task_fail"
  | "llm_request"
  | "llm_response"
  | "tool_call"
  | "tool_result"
  | "state_checkpoint"
  | "checkpoint_restore"
  | "approval_requested"
  | "approval_granted"
  | "approval_rejected"
  | "error";

export interface TraceEntry {
  id: string;
  taskId: string;
  type: TraceEventType;
  timestamp: string;
  iteration: number;
  data: JsonObject;
  durationMs?: number;
}

export interface TaskTrace {
  taskId: string;
  entries: TraceEntry[];
  totalDurationMs: number;
  totalTokens: {
    input: number;
    output: number;
  };
  totalToolCalls: number;
}
