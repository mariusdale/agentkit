import { exec } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { z } from "zod";

import { defineTool } from "../define-tool";
import type { ShellAccessPolicy } from "../../types/tool";
import { assertCommandAllowed, assertPathAllowed } from "./security";

const execAsync = promisify(exec);

const shellInputSchema = z.object({
  command: z.string().min(1),
  cwd: z.string().optional(),
  timeoutMs: z.number().int().positive().max(300_000).optional(),
});

const DEFAULT_BLOCKED_COMMANDS = [
  "dd",
  "diskutil",
  "halt",
  "init",
  "mkfs",
  "poweroff",
  "reboot",
  "rm",
  "shutdown",
  "sudo",
];

export interface ShellToolOptions extends ShellAccessPolicy {
  allowDangerousCommands?: boolean;
}

export function createShellTool(options: ShellToolOptions = {}) {
  return defineTool({
    id: "shell",
    description: "Execute a shell command and return stdout/stderr.",
    inputSchema: shellInputSchema,
    permissions: {
      shell: true,
      maxDurationMs: options.timeoutMs ?? 60_000,
    },
    async execute(input, context) {
      assertCommandAllowed(
        input.command,
        options.allowedCommands,
        options.allowDangerousCommands ? options.blockedCommands : [
          ...DEFAULT_BLOCKED_COMMANDS,
          ...(options.blockedCommands ?? []),
        ],
      );

      const cwd = assertPathAllowed(
        resolve(input.cwd ?? options.defaultCwd ?? process.cwd()),
        options.allowedCwds,
      );

      const result = await execAsync(input.command, {
        cwd,
        timeout: input.timeoutMs ?? options.timeoutMs,
        signal: context.signal,
        maxBuffer: 1024 * 1024,
      });

      return {
        cwd,
        stdout: result.stdout,
        stderr: result.stderr,
      };
    },
  });
}

export const shellTool = createShellTool();

export type ShellToolInput = z.infer<typeof shellInputSchema>;
