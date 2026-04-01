import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { describe, expect, it } from "vitest";

import { createFileReadTool } from "../src/tools/builtin/file-read";
import { createFileWriteTool } from "../src/tools/builtin/file-write";
import { createHttpRequestTool } from "../src/tools/builtin/http-request";
import { createShellTool } from "../src/tools/builtin/shell";
import { ToolRegistry } from "../src/tools/registry";

function createContext() {
  return {
    taskId: "task_safety",
    traceId: "trace_safety",
    memory: {},
    signal: new AbortController().signal,
  };
}

describe("Built-in tool safety", () => {
  it("restricts file reads and writes to configured roots", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentkit-safe-files-"));
    const outside = await mkdtemp(join(tmpdir(), "agentkit-safe-files-outside-"));

    try {
      const allowedFile = join(root, "allowed.txt");
      await writeFile(allowedFile, "hello", "utf8");

      const registry = new ToolRegistry();
      registry.register(createFileReadTool({ roots: [root] }));
      registry.register(createFileWriteTool({ roots: [root] }));

      const readAllowed = await registry.execute("readFile", { path: allowedFile }, createContext(), {
        capabilities: { filesystem: true },
      });
      expect(readAllowed.success).toBe(true);

      const readBlocked = await registry.execute(
        "readFile",
        { path: join(outside, "secret.txt") },
        createContext(),
        { capabilities: { filesystem: true } },
      );
      expect(readBlocked.success).toBe(false);
      expect(readBlocked.error?.code).toBe("PERMISSION_DENIED");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("blocks dangerous shell commands and disallowed working directories", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentkit-safe-shell-"));
    const outside = await mkdtemp(join(tmpdir(), "agentkit-safe-shell-outside-"));

    try {
      const registry = new ToolRegistry();
      registry.register(
        createShellTool({
          allowedCwds: [root],
          allowedCommands: ["pwd"],
        }),
      );

      const allowed = await registry.execute(
        "shell",
        { command: "pwd", cwd: root },
        createContext(),
        { capabilities: { shell: true } },
      );
      expect(allowed.success).toBe(true);

      const blockedCommand = await registry.execute(
        "shell",
        { command: "rm -rf .", cwd: root },
        createContext(),
        { capabilities: { shell: true } },
      );
      expect(blockedCommand.success).toBe(false);
      expect(blockedCommand.error?.code).toBe("PERMISSION_DENIED");

      const blockedCwd = await registry.execute(
        "shell",
        { command: "pwd", cwd: outside },
        createContext(),
        { capabilities: { shell: true } },
      );
      expect(blockedCwd.success).toBe(false);
      expect(blockedCwd.error?.code).toBe("PERMISSION_DENIED");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("enforces network host policies before making requests", async () => {
    const registry = new ToolRegistry();
    registry.register(
      createHttpRequestTool({
        allowedHosts: ["example.com"],
      }),
    );

    const blocked = await registry.execute(
      "httpRequest",
      { url: "https://not-example.com" },
      createContext(),
      { capabilities: { network: true } },
    );

    expect(blocked.success).toBe(false);
    expect(blocked.error?.code).toBe("PERMISSION_DENIED");
  });
});
