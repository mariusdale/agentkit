import type { LLMGenerateParams, LLMProvider, LLMResponse } from "../types/llm";

export type MockResponder =
  | LLMResponse
  | ((params: LLMGenerateParams, callIndex: number) => LLMResponse | Promise<LLMResponse>);

export class MockProvider implements LLMProvider {
  public readonly name = "mock";

  private callIndex = 0;

  public constructor(private readonly responders: MockResponder[]) {}

  public async generate(params: LLMGenerateParams): Promise<LLMResponse> {
    const responder = this.responders[this.callIndex];
    if (!responder) {
      throw new Error(`No mock response configured for call ${this.callIndex}.`);
    }

    this.callIndex += 1;
    return typeof responder === "function"
      ? responder(params, this.callIndex - 1)
      : responder;
  }
}
