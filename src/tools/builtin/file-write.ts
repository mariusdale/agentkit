import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { z } from "zod";

import { defineTool } from "../define-tool";

const fileWriteInputSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  append: z.boolean().default(false),
  encoding: z.enum(["utf8"]).default("utf8"),
});

export const fileWriteTool = defineTool({
  id: "writeFile",
  description: "Write a UTF-8 file to disk, creating parent directories when needed.",
  inputSchema: fileWriteInputSchema,
  permissions: {
    filesystem: true,
    maxDurationMs: 10_000,
  },
  async execute(input) {
    await mkdir(dirname(input.path), { recursive: true });
    await writeFile(input.path, input.content, {
      encoding: input.encoding,
      flag: input.append ? "a" : "w",
    });
    return {
      path: input.path,
      bytesWritten: Buffer.byteLength(input.content, input.encoding),
      append: input.append,
    };
  },
});

export type FileWriteToolInput = z.infer<typeof fileWriteInputSchema>;
