import type { JsonObject } from "./json";
import type { LLMMessage } from "./llm";
import type { TaskRecord } from "./task";

export interface AgentState {
  taskId: string;
  iteration: number;
  memory: JsonObject;
  messages: LLMMessage[];
  plan?: string[];
  currentStep?: number;
  startedAt: string;
  updatedAt: string;
}

export interface CheckpointSnapshot {
  task: TaskRecord;
  state: AgentState;
}

export interface Checkpoint {
  id: string;
  taskId: string;
  iteration: number;
  createdAt: string;
  snapshot: CheckpointSnapshot;
}
