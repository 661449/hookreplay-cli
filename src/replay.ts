import type { ReplayEvent, ReplayOptions, ReplayResult } from "./types.ts";
import { signPayload } from "./hmac.ts";

const ID_LIMIT = 32;

export function parseEventLine(line: string, index: number): ReplayEvent {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    throw new Error(`line ${index + 1}: empty record`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    throw new Error(`line ${index + 1}: invalid json`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`line ${index + 1}: expected object`);
  }
  const record = raw as Record<string, unknown>;
  const { id, target, body, timestamp, headers } = record;
  if (typeof id !== "string" || id.length === 0 || id.length > ID_LIMIT) {
    throw new Error(`line ${index + 1}: bad id`);
  }
  if (typeof target !== "string" || !target.startsWith("/")) {
    throw new Error(`line ${index + 1}: target must be a path`);
  }
  if (typeof body !== "string") {
    throw new Error(`line ${index + 1}: bad body`);
  }
  if (typeof timestamp !== "number" || !Number.isInteger(timestamp) || timestamp <= 0) {
    throw new Error(`line ${index + 1}: bad timestamp`);
  }
  if (headers !== undefined && (typeof headers !== "object" || headers === null || Array.isArray(headers))) {
    throw new Error(`line ${index + 1}: bad headers`);
  }
  return {
    id,
    target,
    body,
    timestamp,
    headers: headers === undefined ? {} : (headers as Record<string, string>),
  };
}

export function parseEvents(text: string): ReplayEvent[] {
  const events: ReplayEvent[] = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim().length === 0) {
      continue;
    }
    events.push(parseEventLine(line, index));
  }
  return events;
}

export function buildHeaders(event: ReplayEvent, options: ReplayOptions): Record<string, string> {
  const signature = signPayload(options.secret, event.timestamp, event.body);
  return {
    "content-type": "application/json",
    [options.header]: `t=${event.timestamp},v1=${signature}`,
    ...event.headers,
  };
}

export async function replayEvent(
  event: ReplayEvent,
  options: ReplayOptions,
): Promise<ReplayResult> {
  if (options.dryRun) {
    return { id: event.id, status: 0, ok: true };
  }
  const url = `${options.endpoint.replace(/\/$/, "")}${event.target}`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: buildHeaders(event, options),
      body: event.body,
    });
    return { id: event.id, status: response.status, ok: response.ok };
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    return { id: event.id, status: 0, ok: false, error: message };
  }
}
