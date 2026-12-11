import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import { startBridge, type BridgeHandle } from './bridge.js';
import { loadOrCreateConfig, verifyToken } from './config.js';
import { createToolHandlers } from './server.js';
import { PinStore } from './store.js';
import type { PinSubmissionInput } from './types.js';

// Valid 1x1 transparent PNG
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SAMPLE_PNG_DATA_URL = `data:image/png;base64,${SAMPLE_PNG_BASE64}`;

const tempDirs: string[] = [];
const activeBridges: BridgeHandle[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptp-mcp-test-'));
  tempDirs.push(dir);
  return dir;
}

function sampleSubmission(overrides: Partial<PinSubmissionInput> = {}): PinSubmissionInput {
  return {
    url: 'http://localhost:3000/dashboard',
    title: 'Billing Dashboard',
    viewport: { width: 1440, height: 900, dpr: 2 },
    consoleErrors: [
      {
        type: 'error',
        message: 'TypeError: Cannot read properties of undefined',
        timestamp: '2026-12-11T10:00:00.000Z',
      },
    ],
    screenshotDataUrl: SAMPLE_PNG_DATA_URL,
    pins: [
      {
        id: 'pin-1',
        number: 1,
        note: 'Align CTA button vertically with heading',
        element: {
          selector: '#upgrade-btn',
          tag: 'button',
          id: 'upgrade-btn',
          classes: ['btn', 'btn-primary'],
          text: 'Upgrade Plan',
          outerHtml: '<button id="upgrade-btn" class="btn btn-primary">Upgrade Plan</button>',
          boundingBox: { x: 420, y: 180, width: 140, height: 40 },
          componentName: 'BillingHeader',
          debugSource: { fileName: 'src/components/BillingHeader.tsx', lineNumber: 42 },
          computedStyles: {
            display: 'inline-flex',
            fontSize: '14px',
            color: 'rgb(255, 255, 255)',
            backgroundColor: 'rgb(99, 102, 241)',
            padding: '8px 16px',
          },
        },
      },
      {
        id: 'pin-2',
        number: 2,
        note: 'Increase contrast on muted helper text',
        element: {
          selector: '.pricing-note',
          tag: 'p',
          classes: ['pricing-note'],
          text: 'Billed annually',
          outerHtml: '<p class="pricing-note">Billed annually</p>',
          boundingBox: { x: 420, y: 230, width: 120, height: 18 },
          computedStyles: {
            color: 'rgb(148, 163, 184)',
            fontSize: '12px',
          },
        },
      },
    ],
    ...overrides,
  };
}

afterEach(async () => {
  while (activeBridges.length > 0) {
    const b = activeBridges.pop();
    if (b) {
      await b.close();
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('config & token security', () => {
  it('creates 0600 config.json with a stable token across calls', () => {
    const dir = makeTempDir();
    const first = loadOrCreateConfig(dir);
    const second = loadOrCreateConfig(dir);

    expect(first.config.token).toBe(second.config.token);
    expect(first.config.token.length).toBeGreaterThanOrEqual(24);
    expect(verifyToken(first.config.token, second.config.token)).toBe(true);
    expect(verifyToken(first.config.token, 'wrong-token')).toBe(false);
    expect(verifyToken(first.config.token, undefined)).toBe(false);

    const mode = fs.statSync(first.paths.configPath).mode & 0o777;
    expect(mode).toBe(0o600);
  });
});

describe('PinStore & tool handlers', () => {
  it('stores pins + PNG capture, filters, resolves, and clears cleanly', () => {
    const dir = makeTempDir();
    const store = new PinStore(dir);
    const handlers = createToolHandlers(store);

    const added = store.addSubmission(sampleSubmission());
    expect(added.pins).toHaveLength(2);
    expect(added.captureId).toBeTruthy();

    // get_pins returns text + PNG image content block
    const res = handlers.getPins({ status: 'open', includeScreenshot: true });
    expect(res.content).toHaveLength(2);
    expect(res.content[0].type).toBe('text');
    if (res.content[0].type === 'text') {
      expect(res.content[0].text).toContain('Align CTA button vertically with heading');
      expect(res.content[0].text).toContain('BillingHeader');
      expect(res.content[0].text).toContain('#upgrade-btn');
      expect(res.content[0].text).toContain('TypeError: Cannot read properties of undefined');
    }
    expect(res.content[1]).toEqual({
      type: 'image',
      data: SAMPLE_PNG_BASE64,
      mimeType: 'image/png',
    });

    // includeScreenshot: false omits image block
    const textOnly = handlers.getPins({ status: 'open', includeScreenshot: false });
    expect(textOnly.content).toHaveLength(1);

    // resolve one pin
    const resolved = handlers.resolvePins({
      pinIds: ['pin-1'],
      resolution: 'Added items-center to header flex container',
    });
    expect(resolved.isError).toBeUndefined();
    expect(store.getStats()).toEqual({ openCount: 1, resolvedCount: 1, totalCount: 2 });

    // clear_pins wipes store and deletes PNG files from captures/
    const cleared = handlers.clearPins();
    expect(cleared.content[0].type).toBe('text');
    expect(store.getStats()).toEqual({ openCount: 0, resolvedCount: 0, totalCount: 0 });
    expect(fs.readdirSync(store.paths.capturesDir)).toEqual([]);
  });

  it('rejects non-PNG screenshot payloads', () => {
    const dir = makeTempDir();
    const store = new PinStore(dir);
    expect(() =>
      store.addSubmission(
        sampleSubmission({
          screenshotDataUrl: 'data:image/png;base64,bm90LWEtcG5n',
        }),
      ),
    ).toThrow(/Invalid PNG/);
  });
});

describe('HTTP bridge auth, CORS, and multi-instance safety', () => {
  it('blocks web origins, enforces X-Pin-Token, and allows chrome-extension origin', async () => {
    const dir = makeTempDir();
    const { config } = loadOrCreateConfig(dir);
    const store = new PinStore(dir);
    const bridge = await startBridge({ store, token: config.token, port: 0 });
    activeBridges.push(bridge);

    expect(bridge.mode).toBe('owner');
    const baseUrl = `http://127.0.0.1:${bridge.port}`;

    // Cross-origin web page blocked with 403
    const evilRes = await fetch(`${baseUrl}/health`, {
      headers: {
        Origin: 'https://evil.example',
        'X-Pin-Token': config.token,
      },
    });
    expect(evilRes.status).toBe(403);
    expect(evilRes.headers.get('access-control-allow-origin')).toBeNull();

    // Missing token rejected with 401
    const unauthRes = await fetch(`${baseUrl}/health`);
    expect(unauthRes.status).toBe(401);

    // Wrong token rejected with 401
    const badTokRes = await fetch(`${baseUrl}/health`, {
      headers: { 'X-Pin-Token': '000000000000000000000000' },
    });
    expect(badTokRes.status).toBe(401);

    // Valid chrome-extension origin + valid token succeeds
    const extOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const healthRes = await fetch(`${baseUrl}/health`, {
      headers: {
        Origin: extOrigin,
        'X-Pin-Token': config.token,
      },
    });
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('access-control-allow-origin')).toBe(extOrigin);
    const healthJson = (await healthRes.json()) as { ok: boolean; service: string; openCount: number };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.service).toBe('pin-to-prompt-mcp');
    expect(healthJson.openCount).toBe(0);

    // POST /pins -> GET /pins -> POST /pins/resolve -> DELETE /pins
    const postRes = await fetch(`${baseUrl}/pins`, {
      method: 'POST',
      headers: {
        Origin: extOrigin,
        'Content-Type': 'application/json',
        'X-Pin-Token': config.token,
      },
      body: JSON.stringify(sampleSubmission()),
    });
    expect(postRes.status).toBe(201);

    const listRes = await fetch(`${baseUrl}/pins?status=open`, {
      headers: { 'X-Pin-Token': config.token },
    });
    const listJson = (await listRes.json()) as { ok: boolean; pins: Array<{ id: string }> };
    expect(listJson.pins).toHaveLength(2);

    // Second instance sharing the same port degrades gracefully to shared mode without EADDRINUSE crash
    const store2 = new PinStore(dir);
    const bridge2 = await startBridge({ store: store2, token: config.token, port: bridge.port });
    activeBridges.push(bridge2);
    expect(bridge2.mode).toBe('shared');

    // Second instance's MCP tools see pins received by first instance and can resolve them
    const handlers2 = createToolHandlers(store2);
    const gotFrom2 = handlers2.getPins({ status: 'open', includeScreenshot: true });
    expect(gotFrom2.content).toHaveLength(2);

    handlers2.resolvePins({ all: true, resolution: 'Fixed both items' });
    const afterResolveRes = await fetch(`${baseUrl}/pins?status=resolved`, {
      headers: { 'X-Pin-Token': config.token },
    });
    const afterResolveJson = (await afterResolveRes.json()) as { ok: boolean; pins: Array<{ status: string }> };
    expect(afterResolveJson.pins).toHaveLength(2);
    expect(afterResolveJson.pins.every((p) => p.status === 'resolved')).toBe(true);
  });
});

describe('real stdio MCP server round-trip', () => {
  it('serves get_pins, resolve_pins, and clear_pins over stdio while receiving HTTP bridge submissions', async () => {
    const dir = makeTempDir();
    const { config } = loadOrCreateConfig(dir);
    // Pick a high ephemeral port unlikely to collide
    const port = 47900 + Math.floor(Math.random() * 900);
    const cliPath = path.resolve(import.meta.dirname, '../dist/cli.js');

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cliPath],
      env: {
        ...process.env,
        PIN_TO_PROMPT_DIR: dir,
        PIN_TO_PROMPT_PORT: String(port),
      },
      stderr: 'pipe',
    });

    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transport);

    try {
      const tools = await client.listTools();
      const toolNames = tools.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual(['clear_pins', 'get_pins', 'resolve_pins']);

      // Submit pins + PNG to the spawned MCP process's localhost bridge
      const postRes = await fetch(`http://127.0.0.1:${port}/pins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pin-Token': config.token,
        },
        body: JSON.stringify(sampleSubmission()),
      });
      expect(postRes.status).toBe(201);

      const getResult = await client.callTool({
        name: 'get_pins',
        arguments: { status: 'open', includeScreenshot: true },
      });
      const content = getResult.content as Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
      expect(content).toHaveLength(2);
      expect(content[0].type).toBe('text');
      expect(content[0].text).toContain('Align CTA button vertically with heading');
      expect(content[1]).toEqual({
        type: 'image',
        data: SAMPLE_PNG_BASE64,
        mimeType: 'image/png',
      });

      const resolveResult = await client.callTool({
        name: 'resolve_pins',
        arguments: { pinIds: ['pin-1'], resolution: 'Centered CTA' },
      });
      const resolveText = (resolveResult.content as Array<{ text?: string }>)[0]?.text || '';
      expect(resolveText).toContain('Resolved 1 pin');

      const clearResult = await client.callTool({
        name: 'clear_pins',
        arguments: {},
      });
      const clearText = (clearResult.content as Array<{ text?: string }>)[0]?.text || '';
      expect(clearText).toContain('Cleared 2 pins');
    } finally {
      await client.close();
    }
  });
});
