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
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: #0b1120;
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      .card {
        width: 100%;
        max-width: 440px;
        background: #111827;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 16px;
        padding: 28px 24px;
        text-align: center;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      }
      .icon {
        width: 52px;
        height: 52px;
        margin: 0 auto 16px;
        border-radius: 14px;
        display: grid;
        place-items: center;
        font-size: 24px;
        font-weight: 700;
        background: rgba(240, 90, 40, 0.16);
        border: 1px solid rgba(240, 90, 40, 0.4);
        color: #fb923c;
      }
      [data-state="paired"] .icon {
        background: rgba(16, 185, 129, 0.16);
        border-color: rgba(16, 185, 129, 0.45);
        color: #34d399;
      }
      [data-state="error"] .icon {
        background: rgba(245, 158, 11, 0.16);
        border-color: rgba(245, 158, 11, 0.45);
        color: #fbbf24;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 19px;
        font-weight: 700;
      }
      .message {
        margin: 0;
        font-size: 14px;
        line-height: 1.5;
        color: #cbd5e1;
      }
      .meta {
        margin: 16px auto 0;
        display: inline-block;
        padding: 6px 10px;
        border-radius: 8px;
        background: #0f172a;
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: #94a3b8;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
      }
      .help {
        margin-top: 18px;
        padding-top: 16px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 12.5px;
        line-height: 1.5;
        color: #94a3b8;
        text-align: left;
      }
      .help code {
        color: #e2e8f0;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
    </style>
  </head>
  <body>
    <main id="ptp-pair-root" class="card" data-pin-to-prompt-pair="1" data-state="waiting">
      <div id="ptp-pair-icon" class="icon" aria-hidden="true">...</div>
      <h1 id="ptp-pair-title">Pairing Pin-to-Prompt...</h1>
      <p id="ptp-pair-message" class="message">
        Connecting to the Pin-to-Prompt Chrome extension automatically.
      </p>
      <div id="ptp-pair-meta" class="meta">${escapedUrl}</div>
      <div id="ptp-pair-help" class="help" hidden>
        Extension not detected yet. Make sure the <strong>Pin-to-Prompt</strong> Chrome extension is installed and
        enabled in Chrome, then run <code>npx -y pin-to-prompt-mcp pair</code> again (or paste your token in the
        extension popup).
      </div>
    </main>
    <script>
      (function () {
        var root = document.getElementById('ptp-pair-root');
        var help = document.getElementById('ptp-pair-help');
        var title = document.getElementById('ptp-pair-title');
        var message = document.getElementById('ptp-pair-message');
        var icon = document.getElementById('ptp-pair-icon');

        setTimeout(function () {
          if (!root || root.getAttribute('data-state') !== 'waiting') return;
          if (!window.location.hash || window.location.hash.length < 17) {
            root.setAttribute('data-state', 'error');
            if (icon) icon.textContent = '!';
            if (title) title.textContent = 'Missing pairing code';
            if (message) message.textContent = 'Run npx -y pin-to-prompt-mcp pair to generate a fresh pairing link.';
          } else if (help) {
            help.hidden = false;
          }
        }, 3000);
      })();
    </script>
  </body>
</html>
`;
}
