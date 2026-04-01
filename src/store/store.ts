import type { AgentState, Checkpoint, CheckpointSnapshot } from "../types/state";
import type { TaskListQuery, TaskRecord } from "../types/task";

export interface TaskStore {
  createTask(task: TaskRecord, state: AgentState): Promise<void>;
  getTask(taskId: string): Promise<TaskRecord | null>;
  updateTask(task: TaskRecord): Promise<void>;
  listTasks(query?: TaskListQuery): Promise<TaskRecord[]>;
  getState(taskId: string): Promise<AgentState | null>;
  saveState(state: AgentState): Promise<void>;
  createCheckpoint(snapshot: CheckpointSnapshot): Promise<Checkpoint>;
  getCheckpoint(taskId: string, checkpointId: string): Promise<Checkpoint | null>;
  listCheckpoints(taskId: string): Promise<Checkpoint[]>;
  restoreCheckpoint(taskId: string, checkpointId: string): Promise<CheckpointSnapshot>;
  deleteTask(taskId: string): Promise<void>;
}
