import { readFile } from "node:fs/promises";

import { z } from "zod";

import { defineTool } from "../define-tool";

const fileReadInputSchema = z.object({
  path: z.string().min(1),
  encoding: z.enum(["utf8"]).default("utf8"),
});

export const fileReadTool = defineTool({
  id: "readFile",
  description: "Read a UTF-8 file from disk.",
  inputSchema: fileReadInputSchema,
  permissions: {
    filesystem: true,
    maxDurationMs: 10_000,
  },
  async execute(input) {
    const contents = await readFile(input.path, input.encoding ?? "utf8");
    return {
      path: input.path,
      content: contents,
    };
  },
});

export type FileReadToolInput = z.infer<typeof fileReadInputSchema>;
