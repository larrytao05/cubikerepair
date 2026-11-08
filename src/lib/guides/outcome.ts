export type GuideWriteOutcome =
  | { kind: "saved"; id: string; version: number; status: "draft" | "published" }
  | { kind: "conflict"; id: string; version?: number; status?: "draft" | "published" }
  | { kind: "invalid"; errors: Record<string, string> }
  | { kind: "forbidden" }
  | { kind: "uncertain" };

export function parseWriteOutcome(value: unknown, expectedId: string, expectedVersion: number, expectedStatus: "draft" | "published"): GuideWriteOutcome {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return { kind: "uncertain" };
  const result: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  if (result.kind === "forbidden") return { kind: "forbidden" };
  if (result.kind === "invalid" && result.errors !== null && typeof result.errors === "object" && !Array.isArray(result.errors)) {
    const entries = Object.entries(result.errors);
    if (entries.length && entries.every(([key, message]) => key.length > 0 && typeof message === "string")) {
      const errors: Record<string, string> = {};
      for (const [key, message] of entries) if (typeof message === "string") errors[key] = message;
      return { kind: "invalid", errors };
    }
  }
  if (result.id !== expectedId) return { kind: "uncertain" };
  if (result.kind === "conflict" && result.version === undefined && result.status === undefined) return { kind: "conflict", id: expectedId };
  if (typeof result.version !== "number" || !Number.isInteger(result.version) || result.version < 1 || (result.status !== "draft" && result.status !== "published")) return { kind: "uncertain" };
  if (result.kind === "saved" && result.version === expectedVersion + 1 && result.status === expectedStatus) return { kind: "saved", id: expectedId, version: result.version, status: result.status };
  if (result.kind === "conflict") return { kind: "conflict", id: expectedId, version: result.version, status: result.status };
  return { kind: "uncertain" };
}
