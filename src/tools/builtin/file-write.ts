import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { z } from "zod";

import { defineTool } from "../define-tool";
import type { FileAccessPolicy } from "../../types/tool";
import { assertPathAllowed } from "./security";

const fileWriteInputSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  append: z.boolean().default(false),
  encoding: z.enum(["utf8"]).default("utf8"),
});

export interface FileWriteToolOptions extends FileAccessPolicy {}

export function createFileWriteTool(options: FileWriteToolOptions = {}) {
  return defineTool({
    id: "writeFile",
    description: "Write a UTF-8 file to disk, creating parent directories when needed.",
    inputSchema: fileWriteInputSchema,
    permissions: {
      filesystem: true,
      maxDurationMs: 10_000,
    },
    async execute(input) {
      const path = assertPathAllowed(input.path, options.roots);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, input.content, {
        encoding: input.encoding,
        flag: input.append ? "a" : "w",
      });
      return {
        path,
        bytesWritten: Buffer.byteLength(input.content, input.encoding),
        append: input.append,
      };
    },
  });
}

export const fileWriteTool = createFileWriteTool();

export type FileWriteToolInput = z.infer<typeof fileWriteInputSchema>;
