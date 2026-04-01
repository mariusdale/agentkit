import { zodToJsonSchema } from "zod-to-json-schema";

import { PermissionError, TimeoutError, ValidationError } from "../core/errors";
import type { JsonValue } from "../types/json";
import type { LLMToolDefinition } from "../types/llm";
import type {
  CapabilityFlags,
  ToolContext,
  ToolDefinition,
  ToolExecutionResult,
} from "../types/tool";
import { toJsonObject, toJsonValue } from "../utils/json";

export interface ToolExecutionOptions {
  allowedTools?: string[];
  capabilities?: CapabilityFlags;
}

function errorResult(
  toolId: string,
  input: JsonValue,
  error: ValidationError | PermissionError | TimeoutError | Error,
  durationMs: number,
): ToolExecutionResult {
  const code = "code" in error && typeof error.code === "string" ? error.code : "TOOL_ERROR";
  return {
    toolId,
    input,
    durationMs,
    success: false,
    error: {
      code,
      message: error.message,
    },
  };
}

function isCapabilityAllowed(
  tool: ToolDefinition,
  capabilities: CapabilityFlags = {},
): boolean {
  if (tool.permissions?.filesystem && !capabilities.filesystem) {
    return false;
  }
  if (tool.permissions?.network && !capabilities.network) {
    return false;
  }
  if (tool.permissions?.shell && !capabilities.shell) {
    return false;
  }
  return true;
}

function withToolTimeout(parentSignal: AbortSignal, timeoutMs?: number): AbortSignal {
  if (!timeoutMs) {
    return parentSignal;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort(new TimeoutError(`Tool execution exceeded ${timeoutMs}ms.`));
  }, timeoutMs);

  parentSignal.addEventListener(
    "abort",
    () => {
      controller.abort(parentSignal.reason);
    },
    { once: true },
  );

  controller.signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timeout);
    },
    { once: true },
  );

  return controller.signal;
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  public register<TInput, TOutput extends JsonValue>(tool: ToolDefinition<TInput, TOutput>): void {
    this.tools.set(tool.id, tool as unknown as ToolDefinition);
  }

  public get(id: string): ToolDefinition | undefined {
    return this.tools.get(id);
  }

  public has(id: string): boolean {
    return this.tools.has(id);
  }

  public list(): ToolDefinition[] {
    return [...this.tools.values()];
  }

  public toLLMTools(allowedIds?: string[]): LLMToolDefinition[] {
    return this.list()
      .filter((tool) => !allowedIds || allowedIds.includes(tool.id))
      .map((tool) => ({
        name: tool.id,
        description: tool.description,
        inputSchema: toJsonObject(zodToJsonSchema(tool.inputSchema, tool.id)),
      }));
  }

  public async execute(
    toolId: string,
    input: unknown,
    context: ToolContext,
    options: ToolExecutionOptions = {},
  ): Promise<ToolExecutionResult> {
    const startedAt = Date.now();
    const safeInput = toJsonValue(input);
    const tool = this.get(toolId);

    if (!tool) {
      return errorResult(
        toolId,
        safeInput,
        new ValidationError(`Tool "${toolId}" is not registered.`),
        Date.now() - startedAt,
      );
    }

    if (options.allowedTools && !options.allowedTools.includes(toolId)) {
      return errorResult(
        toolId,
        safeInput,
        new PermissionError(`Tool "${toolId}" is not allowed for this task.`),
        Date.now() - startedAt,
      );
    }

    if (!isCapabilityAllowed(tool, options.capabilities)) {
      return errorResult(
        toolId,
        safeInput,
        new PermissionError(`Capabilities for tool "${toolId}" are disabled.`),
        Date.now() - startedAt,
      );
    }

    const parsed = tool.inputSchema.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        toolId,
        safeInput,
        new ValidationError(parsed.error.message),
        Date.now() - startedAt,
      );
    }

    const signal = withToolTimeout(context.signal, tool.permissions?.maxDurationMs);
    try {
      const output = await tool.execute(parsed.data, {
        ...context,
        signal,
      });

      return {
        toolId,
        input: safeInput,
        output: toJsonValue(output),
        durationMs: Date.now() - startedAt,
        success: true,
      };
    } catch (error) {
      const normalized =
        error instanceof TimeoutError
          ? error
          : signal.aborted
            ? new TimeoutError("Tool execution was aborted.")
            : error instanceof Error
              ? error
              : new Error(String(error));

      return errorResult(toolId, safeInput, normalized, Date.now() - startedAt);
    }
  }
}
