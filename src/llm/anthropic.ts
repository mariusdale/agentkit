import Anthropic from "@anthropic-ai/sdk";

import { ProviderError } from "../core/errors";
import type {
  LLMGenerateParams,
  LLMMessage,
  LLMProvider,
  LLMResponse,
  LLMToolCall,
  LLMToolDefinition,
} from "../types/llm";
import { toJsonObject } from "../utils/json";

export interface AnthropicProviderConfig {
  apiKey?: string;
  model?: string;
  maxTokens?: number;
}

function toAnthropicMessage(message: LLMMessage): Anthropic.MessageParam {
  if (message.role === "tool") {
    if (!message.toolCallId) {
      throw new ProviderError("Tool messages must include a toolCallId.", false);
    }
    return {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: message.toolCallId,
          content: message.content,
        },
      ],
    };
  }

  if (message.role === "assistant" && message.toolCalls?.length) {
    const content: Anthropic.ContentBlockParam[] = [];
    if (message.content.trim().length > 0) {
      content.push({
        type: "text",
        text: message.content,
      });
    }

    for (const toolCall of message.toolCalls) {
      content.push({
        type: "tool_use",
        id: toolCall.id,
        name: toolCall.name,
        input: toolCall.input,
      });
    }

    return {
      role: "assistant",
      content,
    };
  }

  return {
    role: message.role,
    content: message.content,
  };
}

function toToolSpec(tool: LLMToolDefinition): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: {
      type: "object",
      ...tool.inputSchema,
    },
  };
}

function collectResponse(response: Anthropic.Message): Pick<LLMResponse, "content" | "toolCalls"> {
  const contentBlocks = response.content;
  const content: string[] = [];
  const toolCalls: LLMToolCall[] = [];

  for (const block of contentBlocks) {
    if (block.type === "text") {
      content.push(block.text);
      continue;
    }

    if (block.type === "tool_use") {
      toolCalls.push({
        id: block.id,
        name: block.name,
        input: toJsonObject(block.input),
      });
    }
  }

  return {
    content: content.join("\n").trim(),
    toolCalls,
  };
}

export class AnthropicProvider implements LLMProvider {
  public readonly name = "anthropic";

  private readonly client: Anthropic;

  private readonly model: string;

  private readonly maxTokens: number;

  public constructor(config: AnthropicProviderConfig = {}) {
    const apiKey = config.apiKey ?? process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new ProviderError(
        "Anthropic API key is required. Set ANTHROPIC_API_KEY or pass apiKey.",
        false,
      );
    }

    this.client = new Anthropic({ apiKey });
    this.model = config.model ?? "claude-sonnet-4-20250514";
    this.maxTokens = config.maxTokens ?? 4_096;
  }

  public async generate(params: LLMGenerateParams): Promise<LLMResponse> {
    try {
      const response = await this.client.messages.create({
        model: this.model,
        system: params.system,
        temperature: params.temperature,
        max_tokens: params.maxTokens ?? this.maxTokens,
        tools: params.tools?.map(toToolSpec),
        messages: params.messages.map(toAnthropicMessage),
      });

      const collected = collectResponse(response);
      return {
        content: collected.content,
        toolCalls: collected.toolCalls,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
        stopReason:
          response.stop_reason === "tool_use"
            ? "tool_use"
            : response.stop_reason === "max_tokens"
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
