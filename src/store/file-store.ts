import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { TaskNotFoundError } from "../core/errors";
import type { AgentState, Checkpoint, CheckpointSnapshot } from "../types/state";
import type { TaskListQuery, TaskRecord, TaskStatus } from "../types/task";
import { createId } from "../utils/id";
import type { TaskStore } from "./store";

interface TaskEnvelope {
  task: TaskRecord;
  state: AgentState;
}

function normalizeStatuses(status?: TaskStatus | TaskStatus[]): TaskStatus[] | null {
  if (!status) {
    return null;
  }

  return Array.isArray(status) ? status : [status];
}

async function readJsonFile<T>(path: string): Promise<T | null> {
  try {
    const contents = await readFile(path, "utf8");
    return JSON.parse(contents) as T;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export class FileStore implements TaskStore {
  private readonly baseDir: string;

  public constructor(baseDir = join(process.cwd(), ".agentkit")) {
    this.baseDir = baseDir;
  }

  private get tasksDir(): string {
    return join(this.baseDir, "tasks");
  }

  private get checkpointsDir(): string {
    return join(this.baseDir, "checkpoints");
  }

  private async ensureDirs(): Promise<void> {
    await mkdir(this.tasksDir, { recursive: true });
    await mkdir(this.checkpointsDir, { recursive: true });
  }

  private taskPath(taskId: string): string {
    return join(this.tasksDir, `${taskId}.json`);
  }

  private taskCheckpointDir(taskId: string): string {
    return join(this.checkpointsDir, taskId);
  }

  private checkpointPath(taskId: string, checkpointId: string): string {
    return join(this.taskCheckpointDir(taskId), `${checkpointId}.json`);
  }

  private async readEnvelope(taskId: string): Promise<TaskEnvelope | null> {
    await this.ensureDirs();
    return readJsonFile<TaskEnvelope>(this.taskPath(taskId));
  }

  private async writeEnvelope(taskId: string, envelope: TaskEnvelope): Promise<void> {
    await this.ensureDirs();
    await writeFile(this.taskPath(taskId), JSON.stringify(envelope, null, 2), "utf8");
  }

  public async createTask(task: TaskRecord, state: AgentState): Promise<void> {
    await this.writeEnvelope(task.id, { task, state });
  }

  public async getTask(taskId: string): Promise<TaskRecord | null> {
    return (await this.readEnvelope(taskId))?.task ?? null;
  }

  public async updateTask(task: TaskRecord): Promise<void> {
    const envelope = await this.readEnvelope(task.id);
    if (!envelope) {
      throw new TaskNotFoundError(task.id);
    }
    envelope.task = task;
    await this.writeEnvelope(task.id, envelope);
  }

  public async listTasks(query?: TaskListQuery): Promise<TaskRecord[]> {
    await this.ensureDirs();
    const statuses = normalizeStatuses(query?.status);
    const entries = await readdir(this.tasksDir, { withFileTypes: true });
    const tasks: TaskRecord[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) {
        continue;
      }
      const taskId = entry.name.replace(/\.json$/u, "");
      const task = await this.getTask(taskId);
      if (!task) {
        continue;
      }
      if (statuses && !statuses.includes(task.status)) {
        continue;
      }
      tasks.push(task);
    }

    tasks.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    return tasks;
  }

  public async getState(taskId: string): Promise<AgentState | null> {
    return (await this.readEnvelope(taskId))?.state ?? null;
  }

  public async saveState(state: AgentState): Promise<void> {
    const envelope = await this.readEnvelope(state.taskId);
    if (!envelope) {
      throw new TaskNotFoundError(state.taskId);
    }
    envelope.state = state;
    await this.writeEnvelope(state.taskId, envelope);
  }

  public async createCheckpoint(snapshot: CheckpointSnapshot): Promise<Checkpoint> {
    await this.ensureDirs();
    await mkdir(this.taskCheckpointDir(snapshot.task.id), { recursive: true });

    const checkpoint: Checkpoint = {
      id: createId("ckpt"),
      taskId: snapshot.task.id,
      iteration: snapshot.state.iteration,
      createdAt: new Date().toISOString(),
      snapshot,
    };

    await writeFile(
      this.checkpointPath(snapshot.task.id, checkpoint.id),
      JSON.stringify(checkpoint, null, 2),
      "utf8",
    );

    return checkpoint;
  }

  public async getCheckpoint(taskId: string, checkpointId: string): Promise<Checkpoint | null> {
    await this.ensureDirs();
    return readJsonFile<Checkpoint>(this.checkpointPath(taskId, checkpointId));
  }

  public async listCheckpoints(taskId: string): Promise<Checkpoint[]> {
    await this.ensureDirs();
    const checkpointDir = this.taskCheckpointDir(taskId);
    try {
      const entries = await readdir(checkpointDir, { withFileTypes: true });
      const checkpoints: Checkpoint[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) {
          continue;
        }
        const checkpoint = await readJsonFile<Checkpoint>(
          join(checkpointDir, entry.name),
        );
        if (checkpoint) {
          checkpoints.push(checkpoint);
        }
      }
      checkpoints.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
      return checkpoints;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  public async restoreCheckpoint(taskId: string, checkpointId: string): Promise<CheckpointSnapshot> {
    const checkpoint = await this.getCheckpoint(taskId, checkpointId);
    if (!checkpoint) {
      throw new TaskNotFoundError(`${taskId}:${checkpointId}`);
    }
    await this.writeEnvelope(taskId, checkpoint.snapshot);
    return checkpoint.snapshot;
  }

  public async deleteTask(taskId: string): Promise<void> {
    await rm(this.taskPath(taskId), { force: true });
    await rm(this.taskCheckpointDir(taskId), { recursive: true, force: true });
  }
}
