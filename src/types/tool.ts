import type { z } from "zod";

import type { JsonObject, JsonValue } from "./json";

export type CapabilityName = "shell" | "network" | "filesystem";

export type CapabilityFlags = Partial<Record<CapabilityName, boolean>>;

export interface ToolPermissions {
  network?: boolean;
  filesystem?: boolean;
  shell?: boolean;
  maxDurationMs?: number;
}

export interface FileAccessPolicy {
  roots?: string[];
}

export interface ShellAccessPolicy {
  allowedCommands?: string[];
  blockedCommands?: string[];
  allowedCwds?: string[];
  defaultCwd?: string;
  timeoutMs?: number;
}

export interface NetworkAccessPolicy {
  allowedHosts?: string[];
  blockedHosts?: string[];
  allowHttp?: boolean;
  allowPrivateHosts?: boolean;
  timeoutMs?: number;
}

export interface ToolContext {
  taskId: string;
  traceId: string;
  memory: JsonObject;
  signal: AbortSignal;
}

export interface ToolDefinition<TInput = unknown, TOutput extends JsonValue = JsonValue> {
  id: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  execute: (input: TInput, context: ToolContext) => Promise<TOutput> | TOutput;
  permissions?: ToolPermissions;
}

export interface ToolExecutionResult {
  toolId: string;
  input: JsonValue;
  output?: JsonValue;
  durationMs: number;
  success: boolean;
  error?: {
    code: string;
    message: string;
  };
}
