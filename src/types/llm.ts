import type { JsonObject } from "./json";

export type LLMRole = "user" | "assistant" | "tool";

export interface LLMToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonObject;
}

export interface LLMToolCall {
  id: string;
  name: string;
  input: JsonObject;
}

export interface LLMMessage {
  role: LLMRole;
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: LLMToolCall[];
}

export interface LLMUsage {
  inputTokens: number;
  outputTokens: number;
}

export type LLMStopReason = "completed" | "tool_use" | "max_tokens";

export interface LLMResponse {
  content: string;
  toolCalls: LLMToolCall[];
  usage: LLMUsage;
  stopReason: LLMStopReason;
}

export interface LLMGenerateParams {
  system?: string;
  messages: LLMMessage[];
  tools?: LLMToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface LLMProvider {
  name: string;
  generate(params: LLMGenerateParams): Promise<LLMResponse>;
}
