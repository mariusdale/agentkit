import { readFile } from "node:fs/promises";

import { z } from "zod";

import { defineTool } from "../define-tool";
import type { FileAccessPolicy } from "../../types/tool";
import { assertPathAllowed } from "./security";

const fileReadInputSchema = z.object({
  path: z.string().min(1),
  encoding: z.enum(["utf8"]).default("utf8"),
});

export interface FileReadToolOptions extends FileAccessPolicy {}

export function createFileReadTool(options: FileReadToolOptions = {}) {
  return defineTool({
    id: "readFile",
    description: "Read a UTF-8 file from disk.",
    inputSchema: fileReadInputSchema,
    permissions: {
      filesystem: true,
      maxDurationMs: 10_000,
    },
    async execute(input) {
      const path = assertPathAllowed(input.path, options.roots);
      const contents = await readFile(path, input.encoding ?? "utf8");
      return {
        path,
        content: contents,
      };
    },
  });
}

export const fileReadTool = createFileReadTool();

export type FileReadToolInput = z.infer<typeof fileReadInputSchema>;
