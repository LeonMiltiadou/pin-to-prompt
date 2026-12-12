# Pin-to-Prompt

Click a UI bug in Chrome, add a note and paste the copied prompt into your coding agent.

> Check pin-to-prompt batch #1 (get_pins) and fix the pins.

Your agent gets annotated screenshots, DOM selectors, styles and component hints.

Works with **Claude Code, Claude Desktop, Codex, Gemini, Antigravity, Cursor, Windsurf and Pi**. [Try the demo](https://pin-to-prompt.vercel.app/).

## Install in two steps

1. **[Download the Chrome extension ZIP](https://pin-to-prompt.vercel.app/pin-to-prompt-extension.zip)** and unzip it. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the extracted folder.
2. **Pair your agent.** Run this in a terminal with Node.js 20+ installed. If the package isn't available on npm yet, use [local setup](#local-setup).

   ```sh
   npx -y pin-to-prompt-mcp init
   ```

Open the pairing link in Chrome if another browser opens. Reload your agent. Press **Alt+Shift+P** (**Option+Shift+P** on Mac) on a web page or localhost, click an element or drag a box around a section, then press Enter to save your note. **Send to Agent** copies the batch prompt. Paste it into your chat.

**No MCP yet?** Use **Copy Prompt** after step 1 to paste the full text anywhere. Esc cancels a note or exits Pin Mode.

<details>
<summary>Pairing help and privacy</summary>

- Installed Chrome's extension second? Click **Retry pairing**. After 60 seconds, run `npx -y pin-to-prompt-mcp pair` for a fresh link.
- Run `npx -y pin-to-prompt-mcp status` to check the local bridge, token initialization, agent registrations, installed skills and open batches. A saved token alone doesn't confirm Chrome is paired.
- **Paired · Waiting** means Chrome has saved your token. Open or reload your agent to connect, or choose **Copy instead**. If you see **Token mismatch**, check the token or run setup again.
- Chrome keeps up to four views in memory as you pin down the page. Nearby pins share a screenshot. Extra views still send their notes and DOM context. Clear pins to start again.
- After you start Pin Mode, the extension can include the last five failed fetch or XMLHttpRequest calls on that page. It records the method, origin, path, status and time. It excludes credentials, query strings, fragments, headers and bodies. Paths can still contain personal information.
- Pin-to-Prompt uses a local bridge by default. It requires no account and uploads nothing to a Pin-to-Prompt cloud. Your agent or a remote bridge you configure may send data elsewhere.
- Use **Redact** and drag over sensitive areas before sending. Pixelation affects the screenshot only. Check DOM text, page URLs and console logs separately.

</details>

<details>
<summary>Advanced setup, batch routing, webhooks and remote bridges</summary>

Useful `init` / `pair` flags:
- `--no-skill`: skip the companion skill that `init` installs for Claude Code, Codex CLI, Gemini CLI / Antigravity, Cursor and Pi. Run `pin-to-prompt-mcp status` to see installed skills.
- `--dry-run`: preview detected agents and planned edits without changing files
- `--only claude-code,codex,cursor`: configure specific agents only
- `--local`: register `node /abs/path/to/packages/mcp/dist/cli.js` instead of `npx -y pin-to-prompt-mcp`
- `--no-open`: print the 1-click pairing URL without launching a browser
- `pin-to-prompt-mcp pair`: re-open a fresh 60-second pairing link anytime without editing agent configs

## Multi-Project Batch Routing

Every **Send to Agent** creates an isolated numbered batch (`#1`, `#2`, ...) scoped by site origin so multiple projects and chats never collide:

- **Single open batch:** calling `get_pins()` with no arguments returns that batch's pins and annotated screenshots immediately with zero extra round-trips.
- **Multiple open batches:** calling `get_pins()` returns a compact directory of open batches (`#1`, `#2`, ...) without mixing screenshots across projects, so the agent fetches only its own batch with `get_pins({ batchId: "#4" })`.
- **Safe resolution:** `resolve_pins({ batchId: "#4", resolution: "..." })` and `clear_pins({ batchId: "#4" })` affect only that batch and leave other projects' open pins untouched.

## Optional Generic Targets & Dispatch Webhook (`--targets-url`)

By default the Chrome dock stays uncluttered with zero extra dropdowns. Power users or external orchestrators/IDEs can optionally expose a live target picker in Chrome and receive direct dispatch notifications by passing `--targets-url <base-url>` (or `PIN_TO_PROMPT_TARGETS_URL`), plus optional `--targets-token <token>` (`PIN_TO_PROMPT_TARGETS_TOKEN`, sent as `Authorization: Bearer <token>`):

- `GET <targets-url>/targets` -> returns `{ "targets": [{ "id": "...", "name": "...", "subtitle": "...", "status": "active" }] }`.
- `POST <targets-url>/dispatch` -> receives `{ batchId, targetId, targetName, url, origin, title, pinCount, pins }` after the batch is safely stored in `PinStore`, so the target agent can immediately call `get_pins({ batchId })`.
- If the webhook is unreachable or returns an error, the batch is still saved locally and Chrome automatically falls back to copying `Check pin-to-prompt batch #<n> (get_pins) and fix the pins.`.

## Always-On Daemon & Remote Bridges (`--daemon` + `/mcp`)

By default, coding agents launch `pin-to-prompt-mcp` over stdio and share the local `~/.pin-to-prompt` store.

If you want one persistent bridge shared across multiple agents or exposed over HTTPS/Tailscale (for example, Chrome on your laptop sending pins to a remote Linux dev machine):

```bash
npx -y pin-to-prompt-mcp --daemon
```

- Runs continuously in HTTP-only mode without attaching stdio (safe under systemd/launchd with `/dev/null` stdin).
- Exposes authenticated **Streamable HTTP MCP** at `POST http://127.0.0.1:47832/mcp` (accepts `Authorization: Bearer <token>` or `X-Pin-Token: <token>`) alongside the Chrome extension endpoints (`/health`, `/pins`, `/pins/resolve`, `/pair`).
- In the Chrome extension popup, open **Manual / Remote HTTPS bridge** (**Connection settings** when paired) to edit **Bridge URL** (local `http://127.0.0.1:47832` or a remote `https://...` endpoint) and **Pairing token** (`pin-to-prompt-mcp --print-token`) at any time.

Environment overrides:
- `PIN_TO_PROMPT_PORT`: bridge port (default `47832`).
- `PIN_TO_PROMPT_DIR`: config and store directory (default `~/.pin-to-prompt`).
- `PIN_TO_PROMPT_TARGETS_URL`: optional orchestrator/IDE targets webhook base URL (`GET /targets`, `POST /dispatch`).
- `PIN_TO_PROMPT_TARGETS_TOKEN`: optional Bearer token sent to the targets webhook.

</details>

## Local setup

From a [source checkout](https://github.com/LeonMiltiadou/pin-to-prompt/archive/refs/heads/main.zip), run each command in the extracted folder. Keep the folder in place so your agent can launch the local server.

```sh
npm ci
npm run build:all
node packages/mcp/dist/cli.js init --local
```

If needed, load `packages/extension/dist` in Chrome using step 1. Use `node packages/mcp/dist/cli.js` in place of `npx -y pin-to-prompt-mcp` for other commands.

<details>
<summary>Development and verification</summary>

Run `npm run dev` in a separate terminal for local development.

For verification, `npm test` runs `npm run build:all` before starting its own preview server and Chromium. Run these commands from the repository root.

```sh
npx playwright install chromium
npm test
npm pack --workspace=packages/mcp --dry-run
```

The Vite build includes the installable ZIP. The [journey prompts](tests/journeys/README.md) cover the built site, unpacked Chrome extension and live MCP server alongside the end-to-end suite.

</details>
