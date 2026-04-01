import { OpenAICompatibleProvider, type OpenAICompatibleProviderOptions } from "./openai-compatible";

export interface GeminiProviderOptions extends Omit<OpenAICompatibleProviderOptions, "providerName" | "apiKeyEnv" | "baseURL"> {}

export class GeminiProvider extends OpenAICompatibleProvider {
  public constructor(options: GeminiProviderOptions = {}) {
    super({
      ...options,
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      providerName: "gemini",
      apiKeyEnv: "GEMINI_API_KEY",
      modelEnv: options.modelEnv ?? "GEMINI_MODEL",
      model: options.model ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
    });
  }
}
