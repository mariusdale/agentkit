import { describe, expect, it } from "vitest";

import { createProviderFromEnv } from "../src/llm/from-env";
import { GeminiProvider } from "../src/llm/gemini";
import { OllamaProvider } from "../src/llm/ollama";
import { OpenAICompatibleProvider } from "../src/llm/openai-compatible";
import { OpenAIProvider } from "../src/llm/openai";
import { XAIProvider } from "../src/llm/xai";

describe("LLM providers", () => {
  it("maps OpenAI-compatible tool calls into the internal response shape", async () => {
    const provider = new OpenAICompatibleProvider({
      apiKey: "test",
      model: "test-model",
      client: {
        chat: {
          completions: {
            async create() {
              return {
                choices: [
                  {
                    finish_reason: "tool_calls",
                    message: {
                      content: "calling tool",
                      tool_calls: [
                        {
                          id: "call_1",
                          type: "function",
                          function: {
                            name: "echo",
                            arguments: JSON.stringify({ message: "hello" }),
                          },
                        },
                      ],
                    },
                  },
                ],
                usage: {
                  prompt_tokens: 12,
                  completion_tokens: 4,
                },
              };
            },
          },
        },
      },
    });

    const response = await provider.generate({
      system: "You are helpful.",
      messages: [{ role: "user", content: "say hello" }],
      tools: [
        {
          name: "echo",
          description: "Echoes back a string",
          inputSchema: {
            type: "object",
            properties: {
              message: { type: "string" },
            },
          },
        },
      ],
    });

    expect(response.stopReason).toBe("tool_use");
    expect(response.toolCalls[0]).toEqual({
      id: "call_1",
      name: "echo",
      input: { message: "hello" },
    });
  });

  it("selects built-in providers from environment variables", () => {
    expect(
      createProviderFromEnv({
        AGENTKIT_PROVIDER: "openai",
        OPENAI_API_KEY: "test",
      }),
    ).toBeInstanceOf(OpenAIProvider);

    expect(
      createProviderFromEnv({
        AGENTKIT_PROVIDER: "xai",
        XAI_API_KEY: "test",
        XAI_MODEL: "grok-test",
      }),
    ).toBeInstanceOf(XAIProvider);

    expect(
      createProviderFromEnv({
        AGENTKIT_PROVIDER: "gemini",
        GEMINI_API_KEY: "test",
      }),
    ).toBeInstanceOf(GeminiProvider);

    expect(
      createProviderFromEnv({
        AGENTKIT_PROVIDER: "ollama",
      }),
    ).toBeInstanceOf(OllamaProvider);
  });
});
