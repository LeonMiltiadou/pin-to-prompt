# Pin-to-Prompt

Zero-install, 100% client-side screenshot annotator that generates paired visual feedback and structured prompts for AI coding agents (Claude Code, Codex, Cursor, ChatGPT) and issue trackers.

**Try it live:** https://pin-to-prompt.vercel.app

## Features

- **Instant import:** Press `Cmd+V` / `Ctrl+V` anywhere, drag-and-drop, or upload a screenshot. Nothing ever leaves your browser.
- **Vision-model-friendly markers:** Drop numbered **Pins (`P`)**, drag numbered **Arrows (`A`)** that point at bugs without covering text, or frame regions with **Highlight Boxes (`R`)**.
- **Inline floating quick-notes:** Click or drop any marker to type a note right beside it on the canvas, tag it (`Fix alignment`, `Change copy`, `Spacing`, `Bug`, `Remove`), and hit `Enter`.
- **Irreversible secret redaction (`B`):** Pixelate or black out API keys, emails, or client names directly into the exported PNG canvas.
- **Guided 2-step export:** One click copies the full-resolution annotated PNG to your clipboard, then one click copies the matching numbered prompt (`Claude / Cursor`, `ChatGPT / Chat`, or `GitHub / Linear`).

## Local Development

```bash
npm install
npm run dev
```

## Test & Build

```bash
npm test
npm run build
```
