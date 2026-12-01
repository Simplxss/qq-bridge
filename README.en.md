# qq-bridge · Lagrange.Milky

Connect QQ group and private chats to DeepSeek Harness (DSH) through Lagrange.Milky. The bridge retains its conversation management, personas, memory, allowlists, rate limits, auditing, and local media handling. The QQ gateway is deployed and logged in independently; this project communicates with it only through the Lagrange.Milky HTTP API and Event WebSocket.

## Requirements

- Windows 10 / 11.
- Node.js 22.13+ (use a newer version if required by your DSH release).
- A separately deployed and logged-in Lagrange.Milky instance with HTTP API and Event WebSocket enabled.
- A working DSH instance with its URL and authentication configured.
- FFmpeg / ffprobe when image or audio processing requires them.

## Configure and start

Copy `config.example.json` to `config.json` and configure the deployment-specific values. At minimum:

```json
{
  "milky": {
    "baseUrl": "http://127.0.0.1:3000",
    "accessToken": "",
    "expectedSelfId": null,
    "allowRemote": false
  }
}
```

Also configure DSH authentication, QQ allowlists, the owner account, and the console token. `MILKY_BASE_URL` and `MILKY_ACCESS_TOKEN` can override the gateway URL and token. Remote gateway access is denied by default; enabling it requires `milky.allowRemote: true` and HTTPS by default.

When upgrading from an earlier bridge release, stop both services, back up and move the old `state/` directory, then start with fresh account-bound state. Do not merge old session state or message indexes into the new account binding. Upgrades of an already-running Milky deployment should retain its account marker and message index.

```sh
npm ci
node scripts/setup-dsh.mjs
# Restart DSH to reload the qq / qq-host MCP servers and presets.
npm start
```

The console listens on `http://127.0.0.1:3100` by default. If a crash leaves a lock behind, stop every bridge instance and supervisor before running:

```sh
node scripts/recover-milky-lock.mjs --confirm-stopped
```

This command only recovers a confirmed stale process lock; it does not delete the message index or account marker.

## Protocol and capability boundaries

- HTTP actions use `POST /api/<action>`; events use WebSocket `/event`.
- Message IDs are bridge-local indexes scoped by account and conversation, not native Milky sequence numbers.
- Supported features include text, replies, group-member lookup, recall events, nudges, image and voice sending, and a conversation-scoped local sticker library.
- Merged forwards retain a bounded summary but are not fully expanded. Native QQ favorite synchronization, speech transcription, native face-entity lookup, and outgoing `face` / `market_face` segments are outside the current feature set.
- Media retrieval validates URLs, file sizes, and image content. Local stickers are isolated by conversation.
- Successful HTTP identity verification or a WebSocket handshake does not prove that QQ event delivery is healthy; silence alone is not a disconnect signal.

## Operations

```sh
npm run check:milky   # Read-only HTTP / WS handshake against the configured gateway
npm run test:milky    # Local mocked protocol smoke test
npm run test:audit    # Offline audit regression subset
npm run privacy-scan  # Privacy scan
```

## Documentation and license

- [DSH setup and troubleshooting](docs/guides/DSH_SETUP.md)
- [Milky protocol and operations](docs/guides/MILKY_FINAL.md)
- [Security baseline](docs/guides/SECURITY_BASELINE.md)
- [Documentation index](docs/README.md)

This project is licensed under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party components and data-transfer details are documented in [NOTICE.md](NOTICE.md).
