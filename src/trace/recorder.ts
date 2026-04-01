import type { JsonObject } from "../types/json";
import type { TaskTrace, TraceEntry, TraceEventType } from "../types/trace";
import { createId } from "../utils/id";
import type { TraceStore } from "./store";

export interface TraceLogInput {
  taskId: string;
  type: TraceEventType;
  iteration: number;
  data?: JsonObject;
  durationMs?: number;
}

export interface TraceSink {
  onEntry(entry: TraceEntry, trace: TaskTrace): void | Promise<void>;
}

export class TraceRecorder {
  private readonly sinks: TraceSink[];

  public constructor(
    private readonly store: TraceStore,
    sinks: TraceSink[] = [],
  ) {
    this.sinks = sinks;
  }

  public async log(input: TraceLogInput): Promise<TraceEntry> {
    const entry: TraceEntry = {
      id: createId("evt"),
      taskId: input.taskId,
      type: input.type,
      timestamp: new Date().toISOString(),
      iteration: input.iteration,
      data: input.data ?? {},
      durationMs: input.durationMs,
    };

    await this.store.append(entry);
    const trace = await this.store.getTrace(entry.taskId);
    await Promise.all(this.sinks.map((sink) => sink.onEntry(entry, trace)));
    return entry;
  }

  public async getTrace(taskId: string): Promise<TaskTrace> {
    return this.store.getTrace(taskId);
  }

  public async clear(taskId: string): Promise<void> {
    await this.store.clear(taskId);
  }
}
