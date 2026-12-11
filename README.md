# Pin-to-Prompt

Click UI elements directly on `localhost` (or any web page), jot a short note per pin, and tell Claude Code, Cursor, or Codex **"fix my pins"** with zero copy-paste.

Pin-to-Prompt combines a lightweight **Manifest V3 Chrome Extension** (`packages/extension`) with a **local MCP server** (`packages/mcp`) that delivers numbered DOM selectors, React/Vue/Svelte component hints, computed styles, recent console errors, and an annotated page screenshot straight to your coding agent.

## 2-Minute Local Dogfooding Setup

### 1. Build the extension and local MCP server

```bash
npm install
npm run build:all
```

### 2. Load the unpacked Chrome extension

1. Open `chrome://extensions` in Chrome (or Chromium / Arc / Brave).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select `packages/extension/dist`.
4. Pin **Pin-to-Prompt** to your toolbar (optional: toggle Pin Mode anytime with `Alt+Shift+P`).

### 3. Connect your AI coding agent via MCP

Print your local pairing token and setup snippets:

```bash
node packages/mcp/dist/cli.js --setup
```

Register the local MCP server with your agent:

- **Claude Code:**
  ```bash
  claude mcp add pin-to-prompt -- node /absolute/path/to/pin-to-prompt/packages/mcp/dist/cli.js
  ```
- **Cursor / Windsurf (`mcp.json`):**
  ```json
  {
    "mcpServers": {
      "pin-to-prompt": {
        "command": "node",
        "args": ["/absolute/path/to/pin-to-prompt/packages/mcp/dist/cli.js"]
      }
    }
  }
  ```
- **Codex CLI (`~/.codex/config.toml`):**
  ```toml
  [mcp_servers.pin-to-prompt]
  command = "node"
  args = ["/absolute/path/to/pin-to-prompt/packages/mcp/dist/cli.js"]
  ```

### 4. Pair the extension once and start pinning

1. Click the **Pin-to-Prompt** extension icon, paste the pairing token from `--setup`, and click **Save & Test** (you should see a green **Connected** badge).
2. On any page (e.g. your `localhost` app), press `Alt+Shift+P` or click **Start Pin Mode**.
3. Click any element to drop one numbered pin, type your note, and hit `Enter` (`Esc` cancels and removes accidental pins cleanly).
4. Optional: click the blur icon in the bottom-right floating dock to pixelate sensitive areas before capture.
5. Click **Send to Agent** (or **Copy** for a standalone Markdown prompt without MCP), then tell your coding agent: **"fix my pins"**.

## How It Works

- **Extension (`packages/extension`):** Manifest V3 Shadow DOM overlay, element hover inspector, autofocused inline note popovers, optional irreversible pixelation redaction, and `OffscreenCanvas` annotated screenshot compositing.
- **Local MCP Server (`packages/mcp`):** Stdio MCP server exposing `get_pins` (returns structured DOM context + annotated PNG image block), `resolve_pins`, and `clear_pins`, backed by a localhost-only (`127.0.0.1:47832`) token-authenticated HTTP bridge and a multi-session-safe disk store in `~/.pin-to-prompt/`.
- **Web App (`src/`):** Standalone browser screenshot annotator still builds cleanly at the repository root (`npm run build`).

## Test & Build

```bash
npm run build:all
npm run test:all
```

Environment overrides for the MCP server:
- `PIN_TO_PROMPT_PORT`: custom localhost bridge port (default `47832`).
- `PIN_TO_PROMPT_DIR`: custom store directory (default `~/.pin-to-prompt`).
