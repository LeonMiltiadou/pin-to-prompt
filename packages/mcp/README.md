# pin-to-prompt-mcp

Local MCP server, universal agent auto-installer, and HTTP bridge for the [Pin-to-Prompt](https://github.com/LeonMiltiadou/pin-to-prompt) Chrome extension.

## Quick setup

[Install the Chrome extension](https://pin-to-prompt.vercel.app/#install), then run this command and reload your coding agent.

```bash
npx -y pin-to-prompt-mcp init
```

This single command:
1. Auto-detects installed coding agents (**Claude Code**, **Codex CLI**, **Gemini CLI / Antigravity**, **Cursor**, **Windsurf**, **Claude Desktop**, and **Pi**) and registers `pin-to-prompt` idempotently without clobbering existing settings.
2. Opens a short-lived `http://127.0.0.1:47832/pair#<nonce>` link so the Pin-to-Prompt Chrome extension pairs automatically with no manual token copy-paste.

Useful flags:
- `--no-skill`: skip the companion skill that `init` installs for Claude Code, Codex CLI, Gemini CLI / Antigravity, Cursor and Pi. Run `pin-to-prompt-mcp status` to see installed skills.
- `--dry-run`: preview detected agents and planned edits without writing files
- `--only claude-code,codex,cursor`: configure specific agents only
- `--local`: register the local `node <cli-path>` binary instead of `npx -y pin-to-prompt-mcp`
- `--no-open`: print the pairing link without opening the default browser
- `--no-pair`: configure agents only and skip browser pairing

## Commands

| Command | What it does |
| --- | --- |
| `pin-to-prompt-mcp` | Default stdio MCP server + localhost bridge (`127.0.0.1:47832`) |
| `pin-to-prompt-mcp init` | Configure all detected coding agents and pair the Chrome extension |
| `pin-to-prompt-mcp status` | Check bridge health, token initialization, configured agents, installed skills and open batches |
| `pin-to-prompt-mcp pair` | Generate and open a fresh 60-second 1-click pairing link |
| `pin-to-prompt-mcp --daemon` | Run persistent HTTP-only bridge + Streamable HTTP MCP at `/mcp` (no stdio) |
| `pin-to-prompt-mcp --setup` | Print pairing token and manual config snippets |
| `pin-to-prompt-mcp --print-token` | Print only the local pairing token |

## Persistent Daemon & Streamable HTTP `/mcp`

For shared or remote setups (such as running the bridge on a remote Linux host behind HTTPS/Tailscale while using Chrome on your laptop):

```bash
npx -y pin-to-prompt-mcp --daemon
```

- Serves Streamable HTTP MCP at `POST /mcp` (authenticate with `Authorization: Bearer <token>` or `X-Pin-Token: <token>`).
- Serves the Chrome extension bridge on the same port (`/health`, `/pins`, `/pins/resolve`, `/targets`, `/pair`).
- Shares the same disk store (`~/.pin-to-prompt`) and MCP tools (`get_pins`, `resolve_pins`, `clear_pins`) with numbered batch isolation (`#1`, `#2`, ...).

## Optional Targets & Dispatch Webhook

Pass `--targets-url <base-url>` (or `PIN_TO_PROMPT_TARGETS_URL`) and optional `--targets-token <token>` (`PIN_TO_PROMPT_TARGETS_TOKEN`) to unlock a live target selector pill in the Chrome extension dock:

- `GET <targets-url>/targets` -> `{ "targets": [{ "id": "...", "name": "...", "subtitle": "...", "status": "active" }] }`
- `POST <targets-url>/dispatch` -> receives `{ batchId, targetId, targetName, url, origin, title, pinCount, pins }` after saving the batch to `PinStore`.

## Environment Variables

- `PIN_TO_PROMPT_PORT`: localhost bridge port (default: `47832`)
- `PIN_TO_PROMPT_DIR`: store and config directory (default: `~/.pin-to-prompt`)
- `PIN_TO_PROMPT_TARGETS_URL`: optional targets/dispatch webhook base URL
- `PIN_TO_PROMPT_TARGETS_TOKEN`: optional Bearer token sent to the targets webhook
