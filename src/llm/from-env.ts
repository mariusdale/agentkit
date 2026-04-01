import type { LLMProvider } from "../types/llm";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider } from "./gemini";
import { OllamaProvider } from "./ollama";
import { OpenAIProvider } from "./openai";
import { OpenAICompatibleProvider } from "./openai-compatible";
import { XAIProvider } from "./xai";

export type BuiltInProviderName =
  | "anthropic"
  | "openai"
  | "xai"
  | "gemini"
  | "ollama"
  | "compatible";

export function createProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): LLMProvider {
  const provider = (env.AGENTKIT_PROVIDER ?? "anthropic") as BuiltInProviderName;

  switch (provider) {
    case "anthropic":
      return new AnthropicProvider({
        apiKey: env.ANTHROPIC_API_KEY,
        model: env.ANTHROPIC_MODEL,
      });
    case "openai":
      return new OpenAIProvider({
        apiKey: env.OPENAI_API_KEY,
        model: env.OPENAI_MODEL ?? env.AGENTKIT_MODEL,
      });
    case "xai":
      return new XAIProvider({
        apiKey: env.XAI_API_KEY,
        model: env.XAI_MODEL ?? env.AGENTKIT_MODEL,
      });
    case "gemini":
      return new GeminiProvider({
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL ?? env.AGENTKIT_MODEL,
      });
    case "ollama":
      return new OllamaProvider({
        model: env.OLLAMA_MODEL ?? env.AGENTKIT_MODEL,
      });
    case "compatible":
      return new OpenAICompatibleProvider({
        apiKey: env.AGENTKIT_API_KEY,
        apiKeyEnv: "AGENTKIT_API_KEY",
        baseURL: env.AGENTKIT_BASE_URL,
        model: env.AGENTKIT_MODEL,
        providerName: "compatible",
      });
    default:
      throw new Error(`Unsupported AGENTKIT_PROVIDER "${provider}".`);
  }
}
