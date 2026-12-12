# Pin-to-Prompt

Click UI elements directly on `localhost` (or any web page), jot a short note per pin, and tell **Claude Code, Codex, Gemini, Cursor, Windsurf, or Pi** **"fix my pins"** with zero copy-paste.

Pin-to-Prompt combines a lightweight **Manifest V3 Chrome Extension** (`packages/extension`) with a **universal MCP server & bridge** (`packages/mcp`) that delivers numbered DOM selectors, React/Vue/Svelte component hints, computed styles, recent console errors, and an annotated page screenshot straight to your coding agent.

## 2-Step Setup

### 1. Install the Chrome extension

- Load the extension in Chrome (or Chromium / Arc / Brave):
  - From source: run `npm install && npm run build:all`, open `chrome://extensions`, turn on **Developer mode**, and click **Load unpacked** on `packages/extension/dist`.
  - Packaging for Chrome Web Store: run `npm run package:extension` to produce `packages/extension/pin-to-prompt-extension.zip`.

### 2. Run one command to configure all installed agents & auto-pair

```bash
npx -y pin-to-prompt-mcp init
```

(Working from a local checkout? Run `node packages/mcp/dist/cli.js init --local`.)

`init` automatically:
1. Detects installed coding agents (**Claude Code**, **Codex CLI**, **Gemini CLI / Antigravity**, **Cursor**, **Windsurf**, **Claude Desktop**, and **Pi**) and registers `pin-to-prompt` idempotently without overwriting existing config entries.
2. Opens a short-lived `http://127.0.0.1:47832/pair#<nonce>` confirmation tab so the Chrome extension pairs automatically in one click with no manual token copy-paste.

Useful `init` / `pair` flags:
- `--dry-run`: preview detected agents and planned edits without changing files
- `--only claude-code,codex,cursor`: configure specific agents only
- `--local`: register `node /abs/path/to/packages/mcp/dist/cli.js` instead of `npx -y pin-to-prompt-mcp`
- `--no-open`: print the 1-click pairing URL without launching a browser
- `pin-to-prompt-mcp pair`: re-open a fresh 60-second pairing link anytime without editing agent configs

### 3. Start pinning

1. Start or reload your configured coding agent (or run `npx -y pin-to-prompt-mcp --daemon`) and confirm the extension popup shows a green **Connected** badge.
2. On any page (such as your `localhost` app), press `Alt+Shift+P` or click **Start Pin Mode** in the extension popup.
3. Click any element to drop a numbered pin, type your note, and press `Enter` (`Esc` cancels cleanly).
4. Optional: click the blur icon in the floating dock to pixelate sensitive areas before capture.
5. Click **Send to Agent** (or **Copy** for a standalone Markdown prompt without MCP), then tell your coding agent: **"fix my pins"**.

## Always-On Daemon & Remote Bridges (`--daemon` + `/mcp`)

By default, coding agents launch `pin-to-prompt-mcp` over stdio and share the local `~/.pin-to-prompt` store.

If you want one persistent bridge shared across multiple agents or exposed over HTTPS/Tailscale (for example, Chrome on your laptop sending pins to a remote Linux dev machine):

```bash
npx -y pin-to-prompt-mcp --daemon
```

- Runs continuously in HTTP-only mode without attaching stdio (safe under systemd/launchd with `/dev/null` stdin).
- Exposes authenticated **Streamable HTTP MCP** at `POST http://127.0.0.1:47832/mcp` (accepts `Authorization: Bearer <token>` or `X-Pin-Token: <token>`) alongside the Chrome extension endpoints (`/health`, `/pins`, `/pins/resolve`, `/pair`).
- In the Chrome extension popup, you can edit **Bridge URL** (local `http://127.0.0.1:47832` or a remote `https://...` endpoint) and **Pairing token** (`pin-to-prompt-mcp --print-token`) at any time.

## How It Works

- **Extension (`packages/extension`):** Manifest V3 Shadow DOM overlay, element hover inspector, autofocused inline note popovers, optional irreversible pixelation redaction, `OffscreenCanvas` annotated screenshot compositing, and 1-click `/pair#<nonce>` auto-pairing.
- **MCP Server & Bridge (`packages/mcp`):** Exposes `get_pins` (structured DOM context + annotated PNG image block), `resolve_pins`, and `clear_pins` over both stdio (default) and Streamable HTTP (`/mcp`), backed by a token-authenticated HTTP bridge and a multi-session-safe disk store in `~/.pin-to-prompt/`.
- **Web App (`src/`):** Standalone browser screenshot annotator builds at the repository root (`npm run build`).

## Build, Test & Package

```bash
npm run build:all
npm test                 # real Chromium + unpacked extension + live MCP/CLI E2E suite
npm run package:extension
npm pack --workspace=packages/mcp --dry-run
```

For real human-like exploratory QA, run the AI user-journey prompts in [`tests/journeys/`](tests/journeys/README.md) against the built extension and MCP server.

Environment overrides:
- `PIN_TO_PROMPT_PORT`: bridge port (default `47832`).
- `PIN_TO_PROMPT_DIR`: config and store directory (default `~/.pin-to-prompt`).
