# hookreplay-cli

`hookreplay` takes a JSONL file of signed webhook records and delivers each one
to a local HTTP endpoint. Every request carries an HMAC-SHA256 signature over
`<timestamp>.<body>` so the receiver can exercise the same verification path it
uses in production. The tool is deliberately small: Node built-ins only, no
packages, no build step.

## Quick start

```sh
export HOOK_SECRET=dev-secret
node --experimental-strip-types src/cli.ts events.jsonl --endpoint http://127.0.0.1:8787
```

A single record looks like this:

```json
{"id":"evt_1001","target":"/hooks/orders","body":"{\"order\":42}","timestamp":1700000000}
```

Dry runs print the headers that would be sent:

```sh
node --experimental-strip-types src/cli.ts events.jsonl --dry-run
```

```
[dry-run] evt_1001 -> http://127.0.0.1:8787/hooks/orders
  x-hook-signature: t=1700000000,v1=4f1c...
replayed 1 event(s), 0 failure(s)
```

## Flags

| flag | default | meaning |
| --- | --- | --- |
| `--secret-env` | `HOOK_SECRET` | name of the env var holding the signing secret |
| `--endpoint` | `http://127.0.0.1:8787` | base URL; the record `target` is appended |
| `--header` | `x-hook-signature` | signature header name |
| `--delay` | `0` | milliseconds to wait between deliveries |
| `--dry-run` | off | print signed headers without sending |
| `-h`, `--help` | off | print usage |

The positional argument is the JSONL file. Blank lines are skipped, so files
can be edited by hand without breaking a run.

## Exit codes

- `0` every delivery succeeded, or the run was a dry run
- `1` at least one delivery failed, the input was rejected, or the secret was missing

## Record rules

- `id` is a non-empty string of at most 32 characters
- `target` must start with `/`
- `timestamp` is a positive integer in seconds
- `headers` is optional and overrides generated values

## Tests

```sh
node --experimental-strip-types --test tests/*.test.ts
```

Behaviour worth pinning down lives in `tests/replay.test.ts`: signature
determinism, tampered bodies, JSONL validation, and dry-run delivery.
