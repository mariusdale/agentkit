import { InvalidTaskStateError, TaskNotFoundError } from "./errors";
import type { LLMMessage, LLMResponse, LLMToolCall, LLMProvider } from "../types/llm";
import type { AgentState } from "../types/state";
import type {
  PendingToolCall,
  ResolvedTaskConfig,
  TaskConfig,
  TaskError,
  TaskListQuery,
  TaskRecord,
  TaskResult,
} from "../types/task";
import type { CapabilityFlags, ToolDefinition } from "../types/tool";
import { createId } from "../utils/id";
import { toJsonObject } from "../utils/json";
import type { TaskStore } from "../store/store";
import { ToolRegistry } from "../tools/registry";
import { TraceRecorder } from "../trace/recorder";

export interface AgentRunnerConfig {
  llm: LLMProvider;
  tools: ToolRegistry;
  store: TaskStore;
  trace: TraceRecorder;
  defaults?: Partial<TaskConfig>;
  capabilities?: CapabilityFlags;
}

export interface CreateTaskOptions {
  context?: Record<string, unknown>;
  config?: Partial<TaskConfig>;
}

const DEFAULT_CONFIG: ResolvedTaskConfig = {
  maxIterations: 10,
  timeoutMs: 300_000,
  allowedTools: undefined,
  requireApproval: false,
  temperature: 0,
  systemPrompt: undefined,
  capabilities: {
    shell: false,
    network: false,
    filesystem: false,
  },
  maxTokens: 4_096,
};

function now(): string {
  return new Date().toISOString();
}

function resolveCapabilities(
  runnerCapabilities: CapabilityFlags = {},
  taskCapabilities: CapabilityFlags = {},
): CapabilityFlags {
  return {
    shell: Boolean(runnerCapabilities.shell && taskCapabilities.shell),
    network: Boolean(runnerCapabilities.network && taskCapabilities.network),
    filesystem: Boolean(runnerCapabilities.filesystem && taskCapabilities.filesystem),
  };
}

function resolveTaskConfig(
  defaults: Partial<TaskConfig> = {},
  input: Partial<TaskConfig> = {},
): ResolvedTaskConfig {
  return {
    maxIterations: input.maxIterations ?? defaults.maxIterations ?? DEFAULT_CONFIG.maxIterations,
    timeoutMs: input.timeoutMs ?? defaults.timeoutMs ?? DEFAULT_CONFIG.timeoutMs,
    allowedTools: input.allowedTools ?? defaults.allowedTools ?? DEFAULT_CONFIG.allowedTools,
    requireApproval:
      input.requireApproval ?? defaults.requireApproval ?? DEFAULT_CONFIG.requireApproval,
    temperature: input.temperature ?? defaults.temperature ?? DEFAULT_CONFIG.temperature,
    systemPrompt: input.systemPrompt ?? defaults.systemPrompt ?? DEFAULT_CONFIG.systemPrompt,
    capabilities: {
      ...DEFAULT_CONFIG.capabilities,
      ...defaults.capabilities,
      ...input.capabilities,
    },
    maxTokens: input.maxTokens ?? defaults.maxTokens ?? DEFAULT_CONFIG.maxTokens,
  };
}

function pendingToolCallFromToolCall(toolCall: LLMToolCall, iteration: number): PendingToolCall {
  return {
    toolCallId: toolCall.id,
    toolName: toolCall.name,
    input: toolCall.input,
    iteration,
    requestedAt: now(),
  };
}

function toolResultMessage(toolCallId: string, result: unknown, toolName: string): LLMMessage {
  return {
    role: "tool",
    toolCallId,
    toolName,
    content: JSON.stringify(result),
  };
}

function assistantMessageFromResponse(response: LLMResponse): LLMMessage {
  return {
    role: "assistant",
    content: response.content,
    toolCalls: response.toolCalls.length > 0 ? response.toolCalls : undefined,
  };
}

function buildSystemPrompt(task: TaskRecord, tools: ToolDefinition[], state: AgentState): string {
  const toolLines = tools
    .map((tool) => `- ${tool.id}: ${tool.description}`)
    .join("\n");

  const memory = Object.keys(state.memory).length
    ? `Memory:\n${JSON.stringify(state.memory, null, 2)}`
    : "Memory: none";

  const context = task.context
    ? `Context:\n${JSON.stringify(task.context, null, 2)}`
    : "Context: none";

  return [
    "You are agentkit, a reliable task execution agent.",
    `Goal:\n${task.goal}`,
    context,
    memory,
    "Available tools:",
    toolLines || "- none",
    "Rules:",
    "- Use at most one tool call per response.",
    "- If a tool fails, inspect the returned error and decide how to proceed.",
    "- When the task is complete, respond with the final answer as plain text.",
    "- Do not invent tool results.",
    task.config.systemPrompt ? `Additional instructions:\n${task.config.systemPrompt}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function resultFromResponse(response: LLMResponse): TaskResult {
  return {
    output: response.content,
    usage: response.usage,
  };
}

function taskError(code: string, message: string, recoverable: boolean): TaskError {
  return { code, message, recoverable };
}

export class AgentRunner {
  private readonly inFlight = new Map<string, Promise<TaskRecord>>();

  private readonly abortControllers = new Map<string, AbortController>();

  private readonly defaults: Partial<TaskConfig>;

  private readonly capabilities: CapabilityFlags;

  public constructor(private readonly config: AgentRunnerConfig) {
    this.defaults = config.defaults ?? {};
    this.capabilities = config.capabilities ?? {};
  }

  public listTools(): ToolDefinition[] {
    return this.config.tools.list();
  }

  public async createTask(goal: string, options: CreateTaskOptions = {}): Promise<TaskRecord> {
    const timestamp = now();
    const task: TaskRecord = {
      id: createId("task"),
      goal,
      context: options.context ? toJsonObject(options.context) : undefined,
      config: resolveTaskConfig(this.defaults, options.config),
      status: "pending",
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const state: AgentState = {
      taskId: task.id,
      iteration: 0,
      memory: {},
      messages: [
        {
          role: "user",
          content: goal,
        },
      ],
      startedAt: timestamp,
      updatedAt: timestamp,
    };

    await this.config.store.createTask(task, state);
    await this.config.trace.log({
      taskId: task.id,
      type: "task_created",
      iteration: 0,
      data: {
        goal,
      },
    });

    return task;
  }

  public async run(goal: string, options: CreateTaskOptions = {}): Promise<TaskRecord> {
    const task = await this.createTask(goal, options);
    return this.runTask(task.id);
  }

  public async runTask(taskId: string): Promise<TaskRecord> {
    const existing = this.inFlight.get(taskId);
    if (existing) {
      return existing;
    }

    const runPromise = this.runTaskInternal(taskId).finally(() => {
      this.inFlight.delete(taskId);
    });
    this.inFlight.set(taskId, runPromise);
    return runPromise;
  }

  public async resume(taskId: string): Promise<TaskRecord> {
    const task = await this.getRequiredTask(taskId);
    if (task.status === "waiting_approval") {
      throw new InvalidTaskStateError(
        `Task "${taskId}" is waiting for approval. Use approve() or reject() instead.`,
      );
    }
    if (task.status === "completed" || task.status === "cancelled") {
      throw new InvalidTaskStateError(`Task "${taskId}" is already completed.`);
    }

    task.status = "pending";
    task.error = undefined;
    task.updatedAt = now();
    await this.config.store.updateTask(task);
    return this.runTask(taskId);
  }

  public async approve(taskId: string): Promise<TaskRecord> {
    const task = await this.getRequiredTask(taskId);
    if (task.status !== "waiting_approval" || !task.pendingToolCall) {
      throw new InvalidTaskStateError(`Task "${taskId}" has no pending approval.`);
    }

    task.status = "pending";
    task.updatedAt = now();
    await this.config.store.updateTask(task);
    await this.config.trace.log({
      taskId,
      type: "approval_granted",
      iteration: task.pendingToolCall.iteration,
      data: {
        toolName: task.pendingToolCall.toolName,
      },
    });

    return this.runTask(taskId);
  }

  public async reject(taskId: string, reason = "Rejected by human approval gate."): Promise<TaskRecord> {
    const task = await this.getRequiredTask(taskId);
    const state = await this.getRequiredState(taskId);
    if (task.status !== "waiting_approval" || !task.pendingToolCall) {
      throw new InvalidTaskStateError(`Task "${taskId}" has no pending approval.`);
    }

    task.status = "failed";
    task.error = taskError("APPROVAL_REJECTED", reason, false);
    task.pendingToolCall = undefined;
    task.updatedAt = now();
    await this.config.store.updateTask(task);
    await this.config.trace.log({
      taskId,
      type: "approval_rejected",
      iteration: state.iteration,
      data: {
        reason,
      },
    });
    await this.config.trace.log({
      taskId,
      type: "task_fail",
      iteration: state.iteration,
      data: {
        code: "APPROVAL_REJECTED",
        reason,
      },
    });
    await this.createCheckpoint(task, state);
    return task;
  }

  public async getTask(taskId: string): Promise<TaskRecord | null> {
    return this.config.store.getTask(taskId);
  }

  public async listTasks(query?: TaskListQuery): Promise<TaskRecord[]> {
    return this.config.store.listTasks(query);
  }

  public async getTrace(taskId: string) {
    return this.config.trace.getTrace(taskId);
  }

  public async cancel(taskId: string, reason = "Task cancelled by operator."): Promise<TaskRecord> {
    const task = await this.getRequiredTask(taskId);
    const state = await this.getRequiredState(taskId);

    const controller = this.abortControllers.get(taskId);
    if (controller) {
      controller.abort(new Error(reason));
    }

    if (task.status === "completed" || task.status === "failed" || task.status === "cancelled") {
      return task;
    }

    return this.cancelTask(task, state, reason);
  }

  public async listCheckpoints(taskId: string) {
    return this.config.store.listCheckpoints(taskId);
  }

  public async restoreCheckpoint(taskId: string, checkpointId: string): Promise<TaskRecord> {
    const snapshot = await this.config.store.restoreCheckpoint(taskId, checkpointId);
    const restoredTask: TaskRecord = {
      ...snapshot.task,
      status: snapshot.task.pendingToolCall ? "waiting_approval" : "pending",
      updatedAt: now(),
    };
    const restoredState: AgentState = {
      ...snapshot.state,
      updatedAt: now(),
    };
    await this.config.store.updateTask(restoredTask);
    await this.config.store.saveState(restoredState);
    await this.config.trace.log({
      taskId,
      type: "checkpoint_restore",
      iteration: restoredState.iteration,
      data: {
        checkpointId,
      },
    });
    await this.createCheckpoint(restoredTask, restoredState);
    return restoredTask;
  }

  private async runTaskInternal(taskId: string): Promise<TaskRecord> {
    const task = await this.getRequiredTask(taskId);
    const state = await this.getRequiredState(taskId);

    if (task.status === "completed") {
      return task;
    }

    if (task.status === "waiting_approval") {
      return task;
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    this.abortControllers.set(taskId, controller);
    const timeout = setTimeout(() => {
      controller.abort(new Error(`Task exceeded timeout of ${task.config.timeoutMs}ms.`));
    }, task.config.timeoutMs);

    try {
      task.status = "running";
      task.updatedAt = now();
      await this.config.store.updateTask(task);
      await this.config.trace.log({
        taskId,
        type: "task_start",
        iteration: state.iteration,
        data: {
          goal: task.goal,
        },
      });
      await this.createCheckpoint(task, state);

      if (task.pendingToolCall) {
        const maybeTask = await this.executePendingToolCall(task, state, controller.signal);
        if (maybeTask.status !== "running") {
          return maybeTask;
        }
      }

      for (let iteration = state.iteration; iteration < task.config.maxIterations; iteration += 1) {
        state.iteration = iteration;
        state.updatedAt = now();
        await this.config.store.saveState(state);

        const availableTools = this.getAvailableTools(task);
        const llmTools = this.config.tools.toLLMTools(availableTools.map((tool) => tool.id));

        await this.config.trace.log({
          taskId,
          type: "llm_request",
          iteration,
          data: {
            messageCount: state.messages.length,
            toolCount: llmTools.length,
          },
        });

        const response = await this.config.llm.generate({
          system: buildSystemPrompt(task, availableTools, state),
          messages: state.messages,
          tools: llmTools,
          temperature: task.config.temperature,
          maxTokens: task.config.maxTokens,
          signal: controller.signal,
        });

        await this.config.trace.log({
          taskId,
          type: "llm_response",
          iteration,
          data: {
            stopReason: response.stopReason,
            inputTokens: response.usage.inputTokens,
            outputTokens: response.usage.outputTokens,
          },
        });

        state.messages.push(assistantMessageFromResponse(response));
        state.updatedAt = now();
        await this.config.store.saveState(state);

        if (response.stopReason === "completed") {
          task.status = "completed";
          task.result = resultFromResponse(response);
          task.pendingToolCall = undefined;
          task.error = undefined;
          task.updatedAt = now();
          await this.config.store.updateTask(task);
          await this.config.trace.log({
            taskId,
            type: "task_complete",
            iteration,
            data: {
              output: response.content,
            },
          });
          await this.createCheckpoint(task, state);
          return task;
        }

        if (response.stopReason === "max_tokens") {
          return this.failTask(
            task,
            state,
            taskError("MAX_TOKENS", "LLM response exceeded max tokens.", true),
          );
        }

        if (response.toolCalls.length === 0) {
          return this.failTask(
            task,
            state,
            taskError("EMPTY_TOOL_RESPONSE", "LLM requested tool use without a tool call.", false),
          );
        }

        if (task.config.requireApproval) {
          if (response.toolCalls.length > 1) {
            return this.failTask(
              task,
              state,
              taskError(
                "MULTIPLE_TOOL_CALLS_REQUIRING_APPROVAL",
                "Approval mode expects a single tool call per response.",
                false,
              ),
            );
          }

          task.status = "waiting_approval";
          task.pendingToolCall = pendingToolCallFromToolCall(response.toolCalls[0], iteration);
          task.updatedAt = now();
          await this.config.store.updateTask(task);
          await this.config.trace.log({
            taskId,
            type: "approval_requested",
            iteration,
            data: {
              toolName: task.pendingToolCall.toolName,
              input: task.pendingToolCall.input,
            },
          });
          await this.createCheckpoint(task, state);
          return task;
        }

        for (const toolCall of response.toolCalls) {
          const updatedTask = await this.executeToolCall(task, state, toolCall, controller.signal);
          if (updatedTask.status !== "running") {
            return updatedTask;
          }
        }
      }

      return this.failTask(
        task,
        state,
        taskError("MAX_ITERATIONS", "Task reached the maximum number of iterations.", true),
      );
    } catch (error) {
      if (controller.signal.aborted) {
        return this.cancelTask(
          task,
          state,
          error instanceof Error ? error.message : String(error),
        );
      }

      return this.failTask(
        task,
        state,
        taskError(
          "RUNNER_ERROR",
          error instanceof Error ? error.message : String(error),
          true,
        ),
      );
    } finally {
      this.abortControllers.delete(taskId);
      clearTimeout(timeout);
      const elapsedMs = Date.now() - startedAt;
      if (elapsedMs > task.config.timeoutMs && task.status !== "completed") {
        task.updatedAt = now();
      }
    }
  }

  private async executePendingToolCall(
    task: TaskRecord,
    state: AgentState,
    signal: AbortSignal,
  ): Promise<TaskRecord> {
    const pending = task.pendingToolCall;
    if (!pending) {
      return task;
    }

    const updatedTask = await this.executeToolCall(
      task,
      state,
      {
        id: pending.toolCallId,
        name: pending.toolName,
        input: pending.input,
      },
      signal,
    );

    updatedTask.pendingToolCall = undefined;
    updatedTask.updatedAt = now();
    await this.config.store.updateTask(updatedTask);
    return updatedTask;
  }

  private async executeToolCall(
    task: TaskRecord,
    state: AgentState,
    toolCall: LLMToolCall,
    signal: AbortSignal,
  ): Promise<TaskRecord> {
    await this.config.trace.log({
      taskId: task.id,
      type: "tool_call",
      iteration: state.iteration,
      data: {
        toolName: toolCall.name,
        input: toolCall.input,
      },
    });

    const result = await this.config.tools.execute(
      toolCall.name,
      toolCall.input,
      {
        taskId: task.id,
        traceId: createId("trace"),
        memory: state.memory,
        signal,
      },
      {
        allowedTools: task.config.allowedTools,
        capabilities: resolveCapabilities(this.capabilities, task.config.capabilities),
      },
    );

    await this.config.trace.log({
      taskId: task.id,
      type: "tool_result",
      iteration: state.iteration,
      data: {
        toolName: toolCall.name,
        success: result.success,
        error: result.error?.message,
      },
      durationMs: result.durationMs,
    });

    state.messages.push(toolResultMessage(toolCall.id, result, toolCall.name));
    state.updatedAt = now();
    await this.config.store.saveState(state);

    if (!result.success && result.error?.code === "PERMISSION_DENIED") {
      task.status = "failed";
      task.error = taskError(result.error.code, result.error.message, false);
      task.updatedAt = now();
      await this.config.store.updateTask(task);
      await this.config.trace.log({
        taskId: task.id,
        type: "task_fail",
        iteration: state.iteration,
        data: {
          code: result.error.code,
          message: result.error.message,
        },
      });
      await this.createCheckpoint(task, state);
      return task;
    }

    task.pendingToolCall = undefined;
    task.updatedAt = now();
    await this.config.store.updateTask(task);
    await this.createCheckpoint(task, state);
    return task;
  }

  private getAvailableTools(task: TaskRecord): ToolDefinition[] {
    const enabledCapabilities = resolveCapabilities(this.capabilities, task.config.capabilities);
    return this.config.tools
      .list()
      .filter((tool) => {
        if (task.config.allowedTools && !task.config.allowedTools.includes(tool.id)) {
          return false;
        }
        if (tool.permissions?.filesystem && !enabledCapabilities.filesystem) {
          return false;
        }
        if (tool.permissions?.network && !enabledCapabilities.network) {
          return false;
        }
        if (tool.permissions?.shell && !enabledCapabilities.shell) {
          return false;
        }
        return true;
      });
  }

  private async failTask(
    task: TaskRecord,
    state: AgentState,
    error: TaskError,
  ): Promise<TaskRecord> {
    task.status = "failed";
    task.error = error;
    task.pendingToolCall = undefined;
    task.updatedAt = now();
    await this.config.store.updateTask(task);
    await this.config.trace.log({
      taskId: task.id,
      type: "task_fail",
      iteration: state.iteration,
      data: {
        code: error.code,
        message: error.message,
      },
    });
    await this.createCheckpoint(task, state);
    return task;
  }

  private async cancelTask(
    task: TaskRecord,
    state: AgentState,
    reason: string,
  ): Promise<TaskRecord> {
    task.status = "cancelled";
    task.error = taskError("TASK_CANCELLED", reason, true);
    task.pendingToolCall = undefined;
    task.updatedAt = now();
    await this.config.store.updateTask(task);
    await this.config.trace.log({
      taskId: task.id,
      type: "task_cancelled",
      iteration: state.iteration,
      data: {
        reason,
      },
    });
    await this.createCheckpoint(task, state);
    return task;
  }

  private async createCheckpoint(task: TaskRecord, state: AgentState): Promise<void> {
    const checkpoint = await this.config.store.createCheckpoint({
      task,
      state,
    });
    await this.config.trace.log({
      taskId: task.id,
      type: "state_checkpoint",
      iteration: state.iteration,
      data: {
        checkpointId: checkpoint.id,
      },
    });
  }

  private async getRequiredTask(taskId: string): Promise<TaskRecord> {
    const task = await this.config.store.getTask(taskId);
    if (!task) {
      throw new TaskNotFoundError(taskId);
    }
    return task;
  }

  private async getRequiredState(taskId: string): Promise<AgentState> {
    const state = await this.config.store.getState(taskId);
    if (!state) {
      throw new TaskNotFoundError(taskId);
    }
    return state;
  }
}
