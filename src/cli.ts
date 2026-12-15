import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { ReplayOptions } from "./types.ts";
import { buildHeaders, parseEvents, replayEvent } from "./replay.ts";

const USAGE = [
  "usage: hookreplay <events.jsonl> [options]",
  "",
  "options:",
  "  --secret-env <NAME>  env var holding the signing secret (default HOOK_SECRET)",
  "  --endpoint <URL>     base URL for delivery (default http://127.0.0.1:8787)",
  "  --header <NAME>      signature header name (default x-hook-signature)",
  "  --delay <MS>         pause between deliveries (default 0)",
  "  --dry-run            print signed headers without sending",
  "  -h, --help           show this message",
].join("\n");

export interface CliConfig {
  file: string;
  options: ReplayOptions;
  help: boolean;
}

export function buildOptions(
  argv: string[],
  env: Record<string, string | undefined>,
): CliConfig {
  const parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "secret-env": { type: "string", default: "HOOK_SECRET" },
      endpoint: { type: "string", default: "http://127.0.0.1:8787" },
      header: { type: "string", default: "x-hook-signature" },
      delay: { type: "string", default: "0" },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (parsed.values.help === true) {
    return {
      file: "",
      help: true,
      options: { endpoint: "", secret: "", header: "", delayMs: 0, dryRun: false },
    };
  }

  const file = parsed.positionals[0] ?? "";
  if (file.length === 0) {
    throw new Error("missing events file");
  }

  const delayMs = Number.parseInt(String(parsed.values.delay), 10);
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new Error("--delay must be a non-negative integer");
  }

  const secretName = String(parsed.values["secret-env"]);
  const secret = env[secretName];
  if (secret === undefined || secret.length === 0) {
    throw new Error(`missing secret in ${secretName}`);
  }

  return {
    file,
    help: false,
    options: {
      endpoint: String(parsed.values.endpoint),
      secret,
      header: String(parsed.values.header),
      delayMs,
      dryRun: parsed.values["dry-run"] === true,
    },
  };
}

export async function run(
  argv: string[],
  env: Record<string, string | undefined>,
): Promise<number> {
  const config = buildOptions(argv, env);
  if (config.help) {
    console.log(USAGE);
    return 0;
  }

  const events = parseEvents(readFileSync(config.file, "utf8"));
  let failures = 0;

  for (const [index, event] of events.entries()) {
    if (config.options.dryRun) {
      const headers = buildHeaders(event, config.options);
      console.log(`[dry-run] ${event.id} -> ${config.options.endpoint}${event.target}`);
      console.log(`  ${config.options.header}: ${headers[config.options.header]}`);
    } else {
      const result = await replayEvent(event, config.options);
      const label = result.ok ? "ok" : "fail";
      const detail = result.error === undefined ? "" : ` error=${result.error}`;
      console.log(`${label} ${result.id} status=${result.status}${detail}`);
      if (!result.ok) {
        failures += 1;
      }
    }
    if (config.options.delayMs > 0 && index < events.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, config.options.delayMs));
    }
  }

  console.log(`replayed ${events.length} event(s), ${failures} failure(s)`);
  return failures === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && process.argv[1].endsWith("cli.ts")) {
  run(process.argv.slice(2), process.env)
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(message);
      process.exitCode = 1;
    });
}
