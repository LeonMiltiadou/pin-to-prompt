import crypto from 'node:crypto';

export const DEFAULT_PAIR_TTL_MS = 60_000;
const MAX_PENDING_NONCES = 32;
const NONCE_PATTERN = /^[a-f0-9]{16,128}$/i;

export interface PairingNonceRecord {
  nonce: string;
  createdAt: number;
  expiresAt: number;
}

export interface PairingManagerOptions {
  ttlMs?: number;
  now?: () => number;
  onRedeemed?: (nonce: string) => void;
}

export class PairingManager {
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly onRedeemed?: (nonce: string) => void;
  private readonly nonces = new Map<string, PairingNonceRecord>();

  constructor(options: PairingManagerOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_PAIR_TTL_MS;
    this.now = options.now ?? (() => Date.now());
    this.onRedeemed = options.onRedeemed;
  }

  private pruneExpired(currentTime: number): void {
    for (const [key, record] of this.nonces.entries()) {
      if (currentTime > record.expiresAt) {
        this.nonces.delete(key);
      }
    }
  }

  public createNonce(): { nonce: string; expiresAt: number; expiresInMs: number } {
    const currentTime = this.now();
    this.pruneExpired(currentTime);

    while (this.nonces.size >= MAX_PENDING_NONCES) {
      const oldestKey = this.nonces.keys().next().value;
      if (!oldestKey) break;
      this.nonces.delete(oldestKey);
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = currentTime + this.ttlMs;
    this.nonces.set(nonce, {
      nonce,
      createdAt: currentTime,
      expiresAt,
    });

    return {
      nonce,
      expiresAt,
      expiresInMs: this.ttlMs,
    };
  }

  public redeemNonce(nonce: string | undefined): { ok: true } | { ok: false; reason: 'invalid' | 'expired' } {
    if (typeof nonce !== 'string') {
      return { ok: false, reason: 'invalid' };
    }
    const trimmed = nonce.trim();
    if (!NONCE_PATTERN.test(trimmed)) {
      return { ok: false, reason: 'invalid' };
    }

    const currentTime = this.now();
    const record = this.nonces.get(trimmed);
    if (!record) {
      this.pruneExpired(currentTime);
      return { ok: false, reason: 'invalid' };
    }

    // Single-use: always invalidate immediately on first redemption attempt
    this.nonces.delete(trimmed);
    this.pruneExpired(currentTime);

    if (currentTime > record.expiresAt) {
      return { ok: false, reason: 'expired' };
    }

    this.onRedeemed?.(trimmed);
    return { ok: true };
  }

  public get pendingCount(): number {
    this.pruneExpired(this.now());
    return this.nonces.size;
  }
}

export function renderPairingPageHtml(bridgeUrl: string): string {
  const escapedUrl = bridgeUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="en" data-pin-to-prompt-pair="1">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer" />
    <title>Pair Pin-to-Prompt</title>
    <style>
      :root { color-scheme: dark; font: 14px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif }
      * { box-sizing: border-box }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 20px;
        background: radial-gradient(ellipse at 50% 40%, #242226, transparent 62%), #111114;
        color: #faf9fc;
        -webkit-font-smoothing: antialiased;
      }
      main {
        --signal: #ff805b;
        width: min(440px, 100%);
        background: #1c1c21;
        border: 1px solid #ffffff20;
        border-radius: 22px;
        text-align: center;
        box-shadow: 0 24px 70px #0005, inset 0 1px #ffffff08;
        overflow: hidden;
      }
      [data-state="paired"] { --signal: #67dfaf }
      [data-state="error"] { --signal: #ffca75 }
      header, .route, .icon, footer { display: flex; justify-content: center; align-items: center }
      header { gap: 7px; margin: 28px 0; font-size: 16px; font-weight: 650; letter-spacing: -.5px }
      .route { margin: 32px 0 22px }
      .route svg {
        border: 1px solid #ffffff24;
        padding: 13px;
        border-radius: 15px;
        background: linear-gradient(#343439, #26262c);
        box-shadow: inset 0 1px #ffffff0f, 0 3px 8px #0003;
      }
      .wire { border-top: 2px dotted #ffffff40; width: 42px; margin: 0 6px }
      .icon {
        width: 32px;
        height: 32px;
        border-radius: 50%;
        color: #17171b;
        background: var(--signal);
        font: 700 18px system-ui;
        box-shadow: 0 0 0 5px color-mix(in srgb, var(--signal) 10%, transparent);
      }
      :is([data-state="waiting"], [data-state="connecting"]) .icon {
        background: none;
        border: 3px solid #ffffff22;
        border-top-color: var(--signal);
        animation: spin .9s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg) } }
      @media (prefers-reduced-motion: reduce) { .icon { animation: none !important } }
      h1 { margin: 0 24px 8px; font-size: 23px; letter-spacing: -.7px }
      p, .help { margin: 0 32px; color: #c1c1cc; text-wrap: pretty; overflow-wrap: anywhere }
      .help { margin-top: 16px; font-size: 13px }
      code, kbd { color: #faf9fc; padding: 4px 7px; border-radius: 6px; background: #ffffff0c; border: 1px solid #ffffff1a }
      code { display: inline-block; margin-top: 8px }
      .next { margin-top: 18px; color: #dbdbe3; font-size: 13px }
      main:not([data-state="paired"]) .next, main:not([data-state="error"]) .retry { display: none }
      a { color: #ff9a79 }
      button { font: inherit; font-weight: 650; color: #27140e; background: var(--signal); border: none; border-radius: 9px; padding: 9px 18px; cursor: pointer }
      button:hover { background: #ff9977 }
      footer { margin-top: 30px; gap: 8px; padding: 14px; background: #17171b; border-top: 1px solid #ffffff14; font: 12px ui-monospace, monospace; color: #b0b0ba; overflow-wrap: anywhere }
      footer::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--signal) }
    </style>
  </head>
  <body>
    <main id="ptp-pair-root" data-pin-to-prompt-pair="1" data-state="waiting" aria-live="polite">
      <header>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="#ff805b" aria-hidden="true"><path fill-rule="evenodd" d="M12 23C10 20 3 14.5 3 10a9 9 0 1 1 18 0c0 4.5-7 10-9 13Zm0-9.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/></svg>
        Pin-to-Prompt
      </header>
      <div class="route" aria-hidden="true">
        <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2" y="4" width="20" height="16" rx="4"/><path d="m6 9 3 3-3 3m6 0h5"/></svg>
        <span class="wire"></span>
        <div id="ptp-pair-icon" class="icon"></div>
        <span class="wire"></span>
        <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2" y="3" width="20" height="18" rx="4"/><path d="M2 9h20M6 6h.1M9 6h.1"/></svg>
      </div>
      <h1 id="ptp-pair-title">Pairing extension…</h1>
      <p id="ptp-pair-message">Connecting Chrome to your local bridge.</p>
      <div class="next">Open or reload your coding agent, then press<br><kbd id="shortcut">Alt+Shift+P</kbd> on a web page.</div>
      <div class="help retry">For a fresh link, run<br><code>npx -y pin-to-prompt-mcp pair</code></div>
      <div id="ptp-pair-help" class="help" hidden>
        <button type="button" id="retry">Retry pairing</button>
        <p class="help">Link expired? Run<br><code>npx -y pin-to-prompt-mcp pair</code></p>
      </div>
      <footer id="ptp-pair-meta">${escapedUrl}</footer>
    </main>
    <script>
      (function () {
        var root = document.getElementById('ptp-pair-root');
        var help = document.getElementById('ptp-pair-help');
        var title = document.getElementById('ptp-pair-title');
        var message = document.getElementById('ptp-pair-message');
        var icon = document.getElementById('ptp-pair-icon');

        if (/Mac/.test(navigator.platform)) document.getElementById('shortcut').textContent = 'Option+Shift+P';

        // Reload so Chrome injects the newly installed content script. The
        // fragment stays in this tab and the original link is still single use.
        document.getElementById('retry').onclick = async function () {
          this.disabled = true;
          try {
            const response = await fetch('/pair', { cache: 'no-store' });
            if (response.ok) return location.reload();
          } catch {}
          root.dataset.state = 'error';
          help.hidden = true;
          icon.textContent = '!';
          title.textContent = 'Pairing link expired';
          message.textContent = 'Start pairing again in your terminal.';
        };
        setTimeout(function () {
          if (!root || root.getAttribute('data-state') !== 'waiting') return;
          if (!window.location.hash || window.location.hash.length < 17) {
            root.setAttribute('data-state', 'error');
            if (icon) icon.textContent = '!';
            if (title) title.textContent = 'Missing pairing code';
            if (message) message.textContent = 'This page needs a single-use link from your terminal.';
          } else if (help) {
            root.dataset.state = 'missing';
            icon.textContent = '?';
            title.textContent = 'Extension not detected yet';
            message.innerHTML = '<a href="https://pin-to-prompt.vercel.app/#install" target="_blank" rel="noopener noreferrer">Install Pin-to-Prompt in Chrome</a>, then return here and retry pairing.';
            help.hidden = false;
          }
        }, 1500);
      })();
    </script>
  </body>
</html>
`;
}
