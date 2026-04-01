import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { TaskTrace, TraceEntry } from "../types/trace";

export interface TraceStore {
  append(entry: TraceEntry): Promise<void>;
  getEntries(taskId: string): Promise<TraceEntry[]>;
  getTrace(taskId: string): Promise<TaskTrace>;
  clear(taskId: string): Promise<void>;
}

function summarize(taskId: string, entries: TraceEntry[]): TaskTrace {
  const first = entries[0];
  const last = entries[entries.length - 1];
  const totalTokens = entries.reduce(
    (totals, entry) => {
      const input = Number(entry.data.inputTokens ?? 0);
      const output = Number(entry.data.outputTokens ?? 0);
      return {
        input: totals.input + input,
        output: totals.output + output,
      };
    },
    { input: 0, output: 0 },
  );

  return {
    taskId,
    entries,
    totalDurationMs:
      first && last
        ? new Date(last.timestamp).getTime() - new Date(first.timestamp).getTime()
        : 0,
    totalTokens,
    totalToolCalls: entries.filter((entry) => entry.type === "tool_call").length,
  };
}

export class MemoryTraceStore implements TraceStore {
  private readonly entries = new Map<string, TraceEntry[]>();

  public async append(entry: TraceEntry): Promise<void> {
    const existing = this.entries.get(entry.taskId) ?? [];
    existing.push(structuredClone(entry));
    this.entries.set(entry.taskId, existing);
  }

  public async getEntries(taskId: string): Promise<TraceEntry[]> {
    return (this.entries.get(taskId) ?? []).map((entry) => structuredClone(entry));
  }

  public async getTrace(taskId: string): Promise<TaskTrace> {
    return summarize(taskId, await this.getEntries(taskId));
  }

  public async clear(taskId: string): Promise<void> {
    this.entries.delete(taskId);
  }
}

async function readTraceFile(path: string): Promise<TraceEntry[]> {
  try {
    const contents = await readFile(path, "utf8");
    return JSON.parse(contents) as TraceEntry[];
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export class FileTraceStore implements TraceStore {
  private readonly baseDir: string;

  public constructor(baseDir = join(process.cwd(), ".agentkit")) {
    this.baseDir = join(baseDir, "traces");
  }

  private async ensureDir(): Promise<void> {
    await mkdir(this.baseDir, { recursive: true });
  }

  private tracePath(taskId: string): string {
    return join(this.baseDir, `${taskId}.json`);
  }

  public async append(entry: TraceEntry): Promise<void> {
    await this.ensureDir();
    const entries = await readTraceFile(this.tracePath(entry.taskId));
    entries.push(entry);
    await writeFile(this.tracePath(entry.taskId), JSON.stringify(entries, null, 2), "utf8");
  }

  public async getEntries(taskId: string): Promise<TraceEntry[]> {
    await this.ensureDir();
    return readTraceFile(this.tracePath(taskId));
  }

  public async getTrace(taskId: string): Promise<TaskTrace> {
    return summarize(taskId, await this.getEntries(taskId));
  }

  public async clear(taskId: string): Promise<void> {
    await this.ensureDir();
    await writeFile(this.tracePath(taskId), JSON.stringify([], null, 2), "utf8");
  }
}
