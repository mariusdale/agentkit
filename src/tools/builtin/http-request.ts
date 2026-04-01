import { z } from "zod";

import { defineTool } from "../define-tool";
import { toJsonValue } from "../../utils/json";

const httpRequestInputSchema = z.object({
  url: z.string().url(),
  method: z.string().default("GET"),
  headers: z.record(z.string()).optional(),
  body: z.string().optional(),
});

function headersToObject(headers: Headers): Record<string, string> {
  const output: Record<string, string> = {};
  headers.forEach((value, key) => {
    output[key] = value;
  });
  return output;
}

export const httpRequestTool = defineTool({
  id: "httpRequest",
  description: "Make an HTTP request and return the response status, headers, and body.",
  inputSchema: httpRequestInputSchema,
  permissions: {
    network: true,
    maxDurationMs: 30_000,
  },
  async execute(input, context) {
    const response = await fetch(input.url, {
      method: input.method,
      headers: input.headers,
      body: input.body,
      signal: context.signal,
    });

    const text = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    let body: unknown = text;

    if (contentType.includes("application/json")) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = text;
      }
    }

    return {
      status: response.status,
      statusText: response.statusText,
      headers: headersToObject(response.headers),
      body: toJsonValue(body),
    };
  },
});

export type HttpRequestToolInput = z.infer<typeof httpRequestInputSchema>;
