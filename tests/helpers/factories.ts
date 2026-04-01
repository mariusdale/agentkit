import type { AgentState, CheckpointSnapshot } from "../../src/types/state";
import type { TaskRecord } from "../../src/types/task";

export function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: overrides.id ?? "task_test",
    goal: overrides.goal ?? "Test task",
    context: overrides.context,
    config: overrides.config ?? {
      maxIterations: 3,
      timeoutMs: 1_000,
      allowedTools: undefined,
      requireApproval: false,
      temperature: 0,
      systemPrompt: undefined,
      capabilities: {
        shell: false,
        network: false,
        filesystem: false,
      },
      maxTokens: 256,
    },
    status: overrides.status ?? "pending",
    result: overrides.result,
    error: overrides.error,
    pendingToolCall: overrides.pendingToolCall,
    createdAt: overrides.createdAt ?? "2026-04-01T00:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-04-01T00:00:00.000Z",
  };
}

export function makeState(overrides: Partial<AgentState> = {}): AgentState {
  return {
    taskId: overrides.taskId ?? "task_test",
    iteration: overrides.iteration ?? 0,
    memory: overrides.memory ?? {},
    messages: overrides.messages ?? [{ role: "user", content: "Test task" }],
    plan: overrides.plan,
    currentStep: overrides.currentStep,
    startedAt: overrides.startedAt ?? "2026-04-01T00:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-04-01T00:00:00.000Z",
  };
}

export function makeSnapshot(
  taskOverrides: Partial<TaskRecord> = {},
  stateOverrides: Partial<AgentState> = {},
): CheckpointSnapshot {
  const task = makeTask(taskOverrides);
  const state = makeState({
    taskId: task.id,
    ...stateOverrides,
  });
  return { task, state };
}
