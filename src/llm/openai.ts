import { OpenAICompatibleProvider, type OpenAICompatibleProviderOptions } from "./openai-compatible";

export interface OpenAIProviderOptions extends Omit<OpenAICompatibleProviderOptions, "providerName" | "apiKeyEnv"> {}

export class OpenAIProvider extends OpenAICompatibleProvider {
  public constructor(options: OpenAIProviderOptions = {}) {
    super({
      ...options,
      providerName: "openai",
      apiKeyEnv: "OPENAI_API_KEY",
    });
  }
}
