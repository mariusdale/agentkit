import type { JsonArray, JsonObject, JsonValue } from "../types/json";

function normalizeObject(value: Record<string, unknown>): JsonObject {
  const output: JsonObject = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = toJsonValue(entry);
  }
  return output;
}

function normalizeArray(value: unknown[]): JsonArray {
  return value.map((entry) => toJsonValue(entry));
}

export function toJsonValue(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return normalizeArray(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value && typeof value === "object") {
    return normalizeObject(value as Record<string, unknown>);
  }

  return String(value);
}

export function toJsonObject(value: unknown): JsonObject {
  const normalized = toJsonValue(value);
  if (normalized && typeof normalized === "object" && !Array.isArray(normalized)) {
    return normalized;
  }

  return { value: normalized };
}
