import OpenAI from "openai";

import { ProviderError } from "../core/errors";
import type {
  LLMGenerateParams,
  LLMMessage,
  LLMProvider,
  LLMResponse,
  LLMToolCall,
} from "../types/llm";
import type { JsonObject } from "../types/json";
import { createId } from "../utils/id";
import { toJsonObject } from "../utils/json";

interface OpenAICompatibleUsage {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
}

interface OpenAICompatibleToolCall {
  id?: string | null;
  type?: string | null;
  function?: {
    name?: string | null;
    arguments?: unknown;
  } | null;
}

interface OpenAICompatibleMessage {
  content?: string | null;
  tool_calls?: OpenAICompatibleToolCall[] | null;
}

interface OpenAICompatibleChoice {
  message?: OpenAICompatibleMessage | null;
  finish_reason?: string | null;
}

interface OpenAICompatibleCompletion {
  choices?: OpenAICompatibleChoice[] | null;
  usage?: OpenAICompatibleUsage | null;
}

interface OpenAICompatibleClient {
  chat: {
    completions: {
      create(params: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<OpenAICompatibleCompletion>;
    };
  };
}

export interface OpenAICompatibleProviderOptions {
  apiKey?: string;
  apiKeyEnv?: string;
  baseURL?: string;
  model?: string;
  modelEnv?: string;
  organization?: string;
  project?: string;
  providerName?: string;
  defaultHeaders?: Record<string, string>;
  client?: OpenAICompatibleClient;
}

function parseToolArguments(rawArguments: unknown): JsonObject {
  if (!rawArguments) {
    return {};
  }

  if (typeof rawArguments === "object") {
    return toJsonObject(rawArguments);
  }

  try {
    return toJsonObject(JSON.parse(String(rawArguments)) as unknown);
  } catch (error) {
    throw new ProviderError(
      `Model returned invalid tool arguments: ${error instanceof Error ? error.message : String(error)}`,
      false,
    );
  }
}

function toToolCalls(toolCalls: OpenAICompatibleToolCall[] | null | undefined): LLMToolCall[] {
  return (toolCalls ?? [])
    .filter((toolCall) => toolCall.type === "function" && toolCall.function?.name)
    .map((toolCall) => ({
      id: toolCall.id ?? createId("tool"),
      name: toolCall.function?.name ?? "unknown",
      input: parseToolArguments(toolCall.function?.arguments),
    }));
}

function assistantMessageContent(content: string | null | undefined): string {
  return content ?? "";
}

function toOpenAIMessage(message: LLMMessage): Record<string, unknown> {
  if (message.role === "tool") {
    return {
      role: "tool",
      tool_call_id: message.toolCallId,
      content: message.content,
    };
  }

  if (message.role === "assistant" && message.toolCalls && message.toolCalls.length > 0) {
    return {
      role: "assistant",
      content: message.content,
      tool_calls: message.toolCalls.map((toolCall) => ({
        id: toolCall.id,
        type: "function",
        function: {
          name: toolCall.name,
          arguments: JSON.stringify(toolCall.input),
        },
      })),
    };
  }

  return {
    role: message.role,
    content: message.content,
  };
}

function toOpenAITool(tool: NonNullable<LLMGenerateParams["tools"]>[number]): Record<string, unknown> {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  };
}

export class OpenAICompatibleProvider implements LLMProvider {
  public readonly name: string;

  private readonly client: OpenAICompatibleClient;

  private readonly model: string;

  public constructor(options: OpenAICompatibleProviderOptions = {}) {
    this.name = options.providerName ?? "openai-compatible";

    const apiKey =
      options.apiKey ??
      (options.apiKeyEnv ? process.env[options.apiKeyEnv] : undefined) ??
      process.env.OPENAI_API_KEY ??
      (options.baseURL?.includes("127.0.0.1") || options.baseURL?.includes("localhost")
        ? "ollama"
        : undefined);

    if (!apiKey) {
      throw new ProviderError(
        `API key is required for ${this.name}. Set ${options.apiKeyEnv ?? "OPENAI_API_KEY"} or pass apiKey.`,
        false,
      );
    }

    this.model =
      options.model ??
      (options.modelEnv ? process.env[options.modelEnv] : undefined) ??
      process.env.AGENTKIT_MODEL ??
      "gpt-4o-mini";

    this.client =
      options.client ??
      (new OpenAI({
        apiKey,
        baseURL: options.baseURL,
        organization: options.organization,
        project: options.project,
        defaultHeaders: options.defaultHeaders,
      }) as unknown as OpenAICompatibleClient);
  }

  public async generate(params: LLMGenerateParams): Promise<LLMResponse> {
    try {
      const completion = await this.client.chat.completions.create(
        {
          model: this.model,
          temperature: params.temperature,
          max_tokens: params.maxTokens,
          messages: [
            ...(params.system
              ? [
                  {
                    role: "system",
                    content: params.system,
                  },
                ]
              : []),
            ...params.messages.map(toOpenAIMessage),
          ],
          tools: params.tools?.map(toOpenAITool),
        },
        {
          signal: params.signal,
        },
      );

      const choice = completion.choices?.[0];
      const message = choice?.message;
      const toolCalls = toToolCalls(message?.tool_calls);

      return {
        content: assistantMessageContent(message?.content),
        toolCalls,
        usage: {
          inputTokens: completion.usage?.prompt_tokens ?? 0,
          outputTokens: completion.usage?.completion_tokens ?? 0,
        },
        stopReason:
          toolCalls.length > 0
            ? "tool_use"
            : choice?.finish_reason === "length"
              ? "max_tokens"
              : "completed",
      };
    } catch (error) {
      throw new ProviderError(
        error instanceof Error ? error.message : String(error),
        true,
      );
    }
  }
}
