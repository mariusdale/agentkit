import { OpenAICompatibleProvider, type OpenAICompatibleProviderOptions } from "./openai-compatible";

export interface OllamaProviderOptions extends Omit<OpenAICompatibleProviderOptions, "providerName" | "baseURL" | "apiKeyEnv"> {}

export class OllamaProvider extends OpenAICompatibleProvider {
  public constructor(options: OllamaProviderOptions = {}) {
    super({
      ...options,
      baseURL: "http://127.0.0.1:11434/v1",
      providerName: "ollama",
      apiKey: options.apiKey ?? "ollama",
      modelEnv: options.modelEnv ?? "OLLAMA_MODEL",
      model: options.model ?? process.env.OLLAMA_MODEL ?? "llama3.2",
    });
  }
}
