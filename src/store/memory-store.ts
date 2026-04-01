import { TaskNotFoundError } from "../core/errors";
import type { AgentState, Checkpoint, CheckpointSnapshot } from "../types/state";
import type { TaskListQuery, TaskRecord, TaskStatus } from "../types/task";
import { createId } from "../utils/id";
import { toJsonObject } from "../utils/json";
import type { TaskStore } from "./store";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function normalizeStatuses(status?: TaskStatus | TaskStatus[]): TaskStatus[] | null {
  if (!status) {
    return null;
  }

  return Array.isArray(status) ? status : [status];
}

export class MemoryStore implements TaskStore {
  private readonly tasks = new Map<string, TaskRecord>();

  private readonly states = new Map<string, AgentState>();

  private readonly checkpoints = new Map<string, Checkpoint[]>();

  public async createTask(task: TaskRecord, state: AgentState): Promise<void> {
    this.tasks.set(task.id, clone(task));
    this.states.set(task.id, clone(state));
    this.checkpoints.set(task.id, []);
  }

  public async getTask(taskId: string): Promise<TaskRecord | null> {
    const task = this.tasks.get(taskId);
    return task ? clone(task) : null;
  }

  public async updateTask(task: TaskRecord): Promise<void> {
    if (!this.tasks.has(task.id)) {
      throw new TaskNotFoundError(task.id);
    }
    this.tasks.set(task.id, clone(task));
  }

  public async listTasks(query?: TaskListQuery): Promise<TaskRecord[]> {
    const statuses = normalizeStatuses(query?.status);
    return [...this.tasks.values()]
      .filter((task) => !statuses || statuses.includes(task.status))
      .map((task) => clone(task));
  }

  public async getState(taskId: string): Promise<AgentState | null> {
    const state = this.states.get(taskId);
    return state ? clone(state) : null;
  }

  public async saveState(state: AgentState): Promise<void> {
    if (!this.states.has(state.taskId)) {
      throw new TaskNotFoundError(state.taskId);
    }
    this.states.set(state.taskId, clone(state));
  }

  public async createCheckpoint(snapshot: CheckpointSnapshot): Promise<Checkpoint> {
    const checkpoint: Checkpoint = {
      id: createId("ckpt"),
      taskId: snapshot.task.id,
      iteration: snapshot.state.iteration,
      createdAt: new Date().toISOString(),
      snapshot: clone(snapshot),
    };
    const existing = this.checkpoints.get(snapshot.task.id) ?? [];
    existing.push(checkpoint);
    this.checkpoints.set(snapshot.task.id, existing);
    return clone(checkpoint);
  }

  public async getCheckpoint(taskId: string, checkpointId: string): Promise<Checkpoint | null> {
    const checkpoint = (this.checkpoints.get(taskId) ?? []).find(
      (entry) => entry.id === checkpointId,
    );
    return checkpoint ? clone(checkpoint) : null;
  }

  public async listCheckpoints(taskId: string): Promise<Checkpoint[]> {
    return (this.checkpoints.get(taskId) ?? []).map((checkpoint) => clone(checkpoint));
  }

  public async restoreCheckpoint(taskId: string, checkpointId: string): Promise<CheckpointSnapshot> {
    const checkpoint = await this.getCheckpoint(taskId, checkpointId);
    if (!checkpoint) {
      throw new TaskNotFoundError(`${taskId}:${checkpointId}`);
    }
    this.tasks.set(taskId, clone(checkpoint.snapshot.task));
    this.states.set(taskId, clone(checkpoint.snapshot.state));
    return clone(checkpoint.snapshot);
  }

  public async deleteTask(taskId: string): Promise<void> {
    this.tasks.delete(taskId);
    this.states.delete(taskId);
    this.checkpoints.delete(taskId);
  }
}

export function createEmptyStateSnapshot(task: TaskRecord): CheckpointSnapshot {
  const now = new Date().toISOString();
  return {
    task,
    state: {
      taskId: task.id,
      iteration: 0,
      memory: toJsonObject({}),
      messages: [],
      startedAt: now,
      updatedAt: now,
    },
  };
}
