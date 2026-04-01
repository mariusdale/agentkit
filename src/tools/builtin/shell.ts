import { exec } from "node:child_process";
import { promisify } from "node:util";

import { z } from "zod";

import { defineTool } from "../define-tool";

const execAsync = promisify(exec);

const shellInputSchema = z.object({
  command: z.string().min(1),
  cwd: z.string().optional(),
  timeoutMs: z.number().int().positive().max(300_000).optional(),
});

export const shellTool = defineTool({
  id: "shell",
  description: "Execute a shell command and return stdout/stderr.",
  inputSchema: shellInputSchema,
  permissions: {
    shell: true,
    maxDurationMs: 60_000,
  },
  async execute(input, context) {
    const result = await execAsync(input.command, {
      cwd: input.cwd,
      timeout: input.timeoutMs,
      signal: context.signal,
      maxBuffer: 1024 * 1024,
    });

    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  },
});

export type ShellToolInput = z.infer<typeof shellInputSchema>;
