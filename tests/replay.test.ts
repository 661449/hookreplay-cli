import test from "node:test";
import assert from "node:assert/strict";
import { signPayload, verifySignature } from "../src/hmac.ts";
import { buildHeaders, parseEventLine, parseEvents, replayEvent } from "../src/replay.ts";
import { buildOptions } from "../src/cli.ts";

const record = { id: "evt_1", target: "/hooks/orders", body: '{"n":1}', timestamp: 1700000000 };
const line = JSON.stringify(record);
const baseOptions = {
  endpoint: "http://127.0.0.1:8787",
  secret: "s3cret",
  header: "x-hook-signature",
  delayMs: 0,
  dryRun: true,
};

test("signature is deterministic for the same inputs", () => {
  const first = signPayload("s3cret", 1700000000, '{"n":1}');
  const second = signPayload("s3cret", 1700000000, '{"n":1}');
  assert.equal(first, second);
  assert.equal(first.length, 64);
});

test("verification rejects a tampered body", () => {
  const signature = signPayload("s3cret", 1700000000, '{"n":1}');
  assert.equal(verifySignature("s3cret", 1700000000, '{"n":1}', signature), true);
  assert.equal(verifySignature("s3cret", 1700000000, '{"n":2}', signature), false);
});

test("parseEventLine accepts a complete record", () => {
  const event = parseEventLine(line, 0);
  assert.equal(event.id, "evt_1");
  assert.equal(event.target, "/hooks/orders");
  assert.deepEqual(event.headers, {});
});

test("parseEvents skips blank lines", () => {
  const events = parseEvents(`${line}\n\n${line}\n`);
  assert.equal(events.length, 2);
});

test("parseEvents rejects invalid json", () => {
  assert.throws(() => parseEvents("{oops}\n"), /invalid json/);
});

test("parseEventLine rejects a relative target", () => {
  const bad = JSON.stringify({ id: "evt_2", target: "hooks", body: "{}", timestamp: 1 });
  assert.throws(() => parseEventLine(bad, 3), /line 4/);
});

test("buildHeaders signs the timestamp and body", () => {
  const event = parseEventLine(line, 0);
  const headers = buildHeaders(event, baseOptions);
  const expected = signPayload("s3cret", 1700000000, '{"n":1}');
  assert.equal(headers["x-hook-signature"], `t=1700000000,v1=${expected}`);
  assert.equal(headers["content-type"], "application/json");
});

test("dry run does not perform a request", async () => {
  const event = parseEventLine(line, 0);
  const result = await replayEvent(event, baseOptions);
  assert.equal(result.status, 0);
  assert.equal(result.ok, true);
});

test("buildOptions reads the secret from the named env var", () => {
  const config = buildOptions(["events.jsonl", "--delay", "25"], { HOOK_SECRET: "dev" });
  assert.equal(config.file, "events.jsonl");
  assert.equal(config.options.secret, "dev");
  assert.equal(config.options.delayMs, 25);
  assert.equal(config.options.dryRun, false);
});

test("buildOptions rejects a missing secret", () => {
  assert.throws(() => buildOptions(["events.jsonl"], {}), /missing secret/);
});
