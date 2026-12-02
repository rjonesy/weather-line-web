# Send Weather Line requests to Codex

The optional robot composer sends owner-paired requests to a Mac running a foreground companion. The weather app stays public. Pairing is required for sending requests; no Codex or Apple credential is included in the browser.

The relay backend is hosted separately from this static frontend. Sending requires an owner-configured backend and a running, explicitly paired Mac companion. No companion is installed, started, or set to run automatically by this source.

## Owner setup

1. The owner maintains the relay backend separately on the existing Sites service. It needs the relay routes, a `DB` D1 binding, and the backend's schema migrations. Server routes, schema and signing credentials are not part of this frontend repository.
2. Create a random 256-bit companion key, represented as 43 URL-safe base64 characters. Store its SHA-256 hex digest as the Sites **secret** `CODEX_COMPANION_TOKEN_SHA256`; retain the raw key privately on the owner Mac. The digest is not a Codex login credential. Never place the raw key in source, a URL, a browser bundle, or a shell command argument.
3. In a terminal on that Mac, run `node scripts/codex-companion.mjs --thread <EXISTING_CHAT_UUID> --pair`. Supply the raw companion key at the hidden prompt. The thread is fixed at startup and cannot be changed by submitted requests. The default executable is the Codex CLI bundled with the ChatGPT Mac app; an explicit absolute `--codex` path can select another installed CLI.
4. Enter the displayed five-minute, single-use pairing code in Weather Line. The browser receives a separate 256-bit device token. The server stores only its hash. Pairing is explicit; links never pair automatically.
5. With permission, send a harmless test request and confirm it actually appears in the intended Codex chat. A successful CLI exit acknowledges queueing, not completed execution. `--resume` can warn that the daemon could not resume a queued chat.

The companion runs while that terminal remains open and the Mac is awake. Control-C stops it. It keeps its key in process memory, starts no network listener, opens no tunnel, and adds no login item or launch agent. Other browsers must be paired separately. Disconnect revokes the browser token and cancels its queued requests; a request already dispatched to Codex cannot be recalled.

## Delivery and privacy bounds

The browser sends text and a UUID only. The server accepts no chat IDs, models, commands, filesystem paths, or executable choices. It restricts browser origins to this Site and the public personal GitHub Pages origin. The separately authenticated companion claims jobs over outbound HTTPS and invokes `codex queue` using literal argument arrays with no shell.

Messages are limited to 2,000 characters, ten submissions per device per minute, ten outstanding jobs per device, 200 retained jobs globally, and ten active paired devices. Pairing attempts are rate-limited; pairing codes expire after five minutes. Queued messages expire after 24 hours. Text is erased on expiry and records are removed after the next 24 hours, during subsequent authenticated activity. The inbox does not contain Codex conversation history or results. Sender tokens cannot read another device's requests or claim jobs.

Delivery states are `queued`, `claimed`, `sent`, `needs-review`, and `expired`. The interface must label `sent` as **Sent to Codex**, never completed. A two-minute lost claim becomes **Needs review** and is not reclaimed automatically. Codex's queue interface has no documented idempotency key, so the companion records a dispatch before invoking it. A crash or uncertain exit never causes an automatic repeat execution. If only the acknowledgement was lost, it retries that acknowledgement without re-running Codex.

The local dispatch journal defaults to `~/.local/state/weather-line-codex/dispatch.json`, contains no prompt text, and is written with owner-only permissions. A lock prevents concurrent companions using that journal. After an abrupt crash, inspect the lock and running processes before manually removing a stale `.lock`. Keep the same journal when restarting: deleting it removes local duplicate protection. A journal is bound to the chosen Site and thread. The companion does not save its raw key.

## API contract

- `POST /api/codex/pair` with `{code}` returns `{deviceId,deviceToken}`.
- `DELETE /api/codex/pair` with the device bearer revokes it.
- `POST /api/codex/messages` with device bearer and `{id,text}` queues a request. Repeating the same ID/text/device is idempotent; changed text or another device receives a conflict.
- `GET /api/codex/messages?id=<UUID>` with device bearer reads only that device's status.
- `POST /api/codex/companion` with companion bearer supports only `pair`, `claim`, and claim-token-bound `ack`. The browser never has this credential.

Responses are not cached. If storage or the companion secret is missing, send/pair requests return `503 NOT_CONFIGURED`. The public forecast continues to work.

Supported Codex interfaces: [queue command](https://learn.chatgpt.com/docs/developer-commands?surface=cli#codex-queue), [existing-chat deep links](https://learn.chatgpt.com/docs/reference/commands#deep-links).
