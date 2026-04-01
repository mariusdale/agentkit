import { OpenAICompatibleProvider, type OpenAICompatibleProviderOptions } from "./openai-compatible";

export interface XAIProviderOptions extends Omit<OpenAICompatibleProviderOptions, "providerName" | "apiKeyEnv" | "baseURL"> {}

export class XAIProvider extends OpenAICompatibleProvider {
  public constructor(options: XAIProviderOptions = {}) {
    super({
      ...options,
      baseURL: "https://api.x.ai/v1",
      providerName: "xai",
      apiKeyEnv: "XAI_API_KEY",
      modelEnv: options.modelEnv ?? "XAI_MODEL",
    });
  }
}
