import type { JsonValue } from "../types/json";
import type { ToolDefinition } from "../types/tool";

export function defineTool<TInput, TOutput extends JsonValue>(
  definition: ToolDefinition<TInput, TOutput>,
): ToolDefinition<TInput, TOutput> {
  return definition;
}
