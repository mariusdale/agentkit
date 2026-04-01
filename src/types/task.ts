import type { JsonObject } from "./json";
import type { LLMUsage } from "./llm";
import type { CapabilityFlags } from "./tool";

export type TaskStatus =
  | "pending"
  | "running"
  | "waiting_approval"
  | "completed"
  | "cancelled"
  | "failed";

export interface TaskConfig {
  maxIterations?: number;
  timeoutMs?: number;
  allowedTools?: string[];
  requireApproval?: boolean;
  temperature?: number;
  systemPrompt?: string;
  capabilities?: CapabilityFlags;
  maxTokens?: number;
}

export interface ResolvedTaskConfig {
  maxIterations: number;
  timeoutMs: number;
  allowedTools?: string[];
  requireApproval: boolean;
  temperature: number;
  systemPrompt?: string;
  capabilities: CapabilityFlags;
  maxTokens: number;
}

export interface TaskResult {
  output: string;
  confidence?: number;
  metadata?: JsonObject;
  usage?: LLMUsage;
}

export interface TaskError {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface PendingToolCall {
  toolCallId: string;
  toolName: string;
  input: JsonObject;
  requestedAt: string;
  iteration: number;
}

export interface TaskRecord {
  id: string;
  goal: string;
  context?: JsonObject;
  config: ResolvedTaskConfig;
  status: TaskStatus;
  result?: TaskResult;
  error?: TaskError;
  pendingToolCall?: PendingToolCall;
  createdAt: string;
  updatedAt: string;
}

export interface TaskListQuery {
  status?: TaskStatus | TaskStatus[];
}
