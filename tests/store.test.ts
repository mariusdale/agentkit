import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { afterEach, describe, expect, it } from "vitest";

import { FileStore } from "../src/store/file-store";
import { MemoryStore } from "../src/store/memory-store";
import type { TaskStore } from "../src/store/store";
import { makeSnapshot, makeState, makeTask } from "./helpers/factories";

const cleanupPaths: string[] = [];

async function createFileStore(): Promise<TaskStore> {
  const dir = await mkdtemp(join(tmpdir(), "agentkit-store-"));
  cleanupPaths.push(dir);
  return new FileStore(dir);
}

function createMemoryStore(): TaskStore {
  return new MemoryStore();
}

afterEach(async () => {
  await Promise.all(cleanupPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function sharedStoreTests(name: string, createStore: () => Promise<TaskStore> | TaskStore): void {
  describe(name, () => {
    it("creates, fetches, lists, and filters tasks", async () => {
      const store = await createStore();
      await store.createTask(makeTask({ id: "task_a", status: "pending" }), makeState({ taskId: "task_a" }));
      await store.createTask(makeTask({ id: "task_b", status: "failed" }), makeState({ taskId: "task_b" }));

      const task = await store.getTask("task_a");
      expect(task?.id).toBe("task_a");

      const allTasks = await store.listTasks();
      expect(allTasks).toHaveLength(2);

      const failedTasks = await store.listTasks({ status: "failed" });
      expect(failedTasks).toHaveLength(1);
      expect(failedTasks[0]?.id).toBe("task_b");
    });

    it("saves state and restores from a checkpoint", async () => {
      const store = await createStore();
      const initialTask = makeTask({ id: "task_checkpoint" });
      const initialState = makeState({
        taskId: "task_checkpoint",
        memory: { phase: "start" },
      });
      await store.createTask(initialTask, initialState);

      const checkpoint = await store.createCheckpoint(makeSnapshot(
        { id: "task_checkpoint", status: "running" },
        { taskId: "task_checkpoint", iteration: 1, memory: { phase: "saved" } },
      ));

      await store.saveState(
        makeState({
          taskId: "task_checkpoint",
          iteration: 99,
          memory: { phase: "mutated" },
        }),
      );

      const restored = await store.restoreCheckpoint("task_checkpoint", checkpoint.id);
      expect(restored.state.iteration).toBe(1);
      expect(restored.state.memory.phase).toBe("saved");
    });

    it("persists pending approval metadata across reloads", async () => {
      const store = await createStore();
      const task = makeTask({
        id: "task_approval",
        status: "waiting_approval",
        pendingToolCall: {
          toolCallId: "toolcall_1",
          toolName: "shell",
          input: { command: "pwd" },
          requestedAt: "2026-04-01T00:00:00.000Z",
          iteration: 1,
        },
      });

      await store.createTask(task, makeState({ taskId: task.id }));

      const loaded = await store.getTask(task.id);
      expect(loaded?.pendingToolCall?.toolName).toBe("shell");
      expect(loaded?.status).toBe("waiting_approval");
    });
  });
}

sharedStoreTests("MemoryStore", createMemoryStore);
sharedStoreTests("FileStore", createFileStore);
