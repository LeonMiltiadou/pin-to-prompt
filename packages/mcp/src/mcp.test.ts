import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import {
  probeExistingBridge,
  requestPairNonceFromRunningBridge,
  startBridge,
  type BridgeHandle,
} from './bridge.js';
import { loadOrCreateConfig, verifyToken } from './config.js';
import { PairingManager } from './pairing.js';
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

  it('returns 400 for malformed // request targets without crashing and never sends X-Pin-Token to impostor listeners', async () => {
    const dir = makeTempDir();
    const { config } = loadOrCreateConfig(dir);
    const store = new PinStore(dir);
    const bridge = await startBridge({ store, token: config.token, port: 0 });
    activeBridges.push(bridge);

    // Raw HTTP request with malformed authority target `//%zz` must return 400 cleanly
    const malformedStatus = await new Promise<number>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: bridge.port, path: '//%zz', method: 'GET' }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(malformedStatus).toBe(400);

    // Bridge stays healthy after malformed request
    expect(await probeExistingBridge('127.0.0.1', bridge.port, config.token)).toBe(true);

    // Impostor server on a different port must NEVER receive X-Pin-Token from probe or pair nonce request
    const receivedHeaders: Array<http.IncomingHttpHeaders> = [];
    const impostor = http.createServer((req, res) => {
      receivedHeaders.push({ ...req.headers });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, service: 'pin-to-prompt-mcp', proof: 'forged' }));
    });
    await new Promise<void>((resolve) => impostor.listen(0, '127.0.0.1', () => resolve()));
    const impostorPort = (impostor.address() as { port: number }).port;

    try {
      expect(await probeExistingBridge('127.0.0.1', impostorPort, config.token)).toBe(false);
      const pairRes = await requestPairNonceFromRunningBridge('127.0.0.1', impostorPort, config.token);
      expect(pairRes.ok).toBe(false);
      expect(receivedHeaders.length).toBeGreaterThanOrEqual(2);
      for (const headers of receivedHeaders) {
        expect(headers['x-pin-token']).toBeUndefined();
        expect(headers.authorization).toBeUndefined();
      }
    } finally {
      await new Promise<void>((resolve) => impostor.close(() => resolve()));
    }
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

describe('1-click /pair nonce generation, single-use redemption, expiry, and origin enforcement', () => {
  it('serves /pair confirmation page, redeems once for extension/bridge origin, rejects reuse, expiry, and evil origins', async () => {
    const dir = makeTempDir();
    const { config } = loadOrCreateConfig(dir);
    const store = new PinStore(dir);

    let fakeNow = 1_700_000_000_000;
    const pairing = new PairingManager({ ttlMs: 60_000, now: () => fakeNow });
    const bridge = await startBridge({ store, token: config.token, port: 0, pairing });
    activeBridges.push(bridge);

    const baseUrl = `http://127.0.0.1:${bridge.port}`;
    const extOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';

    // GET /pair serves confirmation HTML without requiring auth token
    const pairPageRes = await fetch(`${baseUrl}/pair`);
    expect(pairPageRes.status).toBe(200);
    expect(pairPageRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(pairPageRes.headers.get('cache-control')).toBe('no-store');
    const html = await pairPageRes.text();
    expect(html).toContain('data-pin-to-prompt-pair="1"');

    // POST /pair/create requires auth token
    const unauthCreate = await fetch(`${baseUrl}/pair/create`, { method: 'POST' });
    expect(unauthCreate.status).toBe(401);

    const createRes = await fetch(`${baseUrl}/pair/create`, {
      method: 'POST',
      headers: { 'X-Pin-Token': config.token },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { ok: boolean; nonce: string; pairUrl: string };
    expect(created.ok).toBe(true);
    expect(created.nonce).toMatch(/^[a-f0-9]{32}$/);
    expect(created.pairUrl).toBe(`${baseUrl}/pair#${created.nonce}`);

    // Invalid origins (external site, different localhost port, or missing Origin) are rejected with 403
    const evilOriginRes = await fetch(`${baseUrl}/pair/redeem`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ nonce: created.nonce }),
    });
    expect(evilOriginRes.status).toBe(403);

    const otherPortRes = await fetch(`${baseUrl}/pair/redeem`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
      body: JSON.stringify({ nonce: created.nonce }),
    });
    expect(otherPortRes.status).toBe(403);

    const missingOriginRes = await fetch(`${baseUrl}/pair/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nonce: created.nonce }),
    });
    expect(missingOriginRes.status).toBe(403);

    // Valid chrome-extension origin redeems once and returns token + bridgeUrl
    const redeemRes = await fetch(`${baseUrl}/pair/redeem`, {
      method: 'POST',
      headers: { Origin: extOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nonce: created.nonce }),
    });
    expect(redeemRes.status).toBe(200);
    expect(redeemRes.headers.get('access-control-allow-origin')).toBe(extOrigin);
    const redeemed = (await redeemRes.json()) as { ok: boolean; token: string; bridgeUrl: string };
    expect(redeemed).toEqual({
      ok: true,
      token: config.token,
      bridgeUrl: baseUrl,
    });

    // Reusing the same nonce fails immediately (single-use)
    const reuseRes = await fetch(`${baseUrl}/pair/redeem`, {
      method: 'POST',
      headers: { Origin: extOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nonce: created.nonce }),
    });
    expect(reuseRes.status).toBe(401);

    // Nonce expires strictly after 60s TTL
    const expiring = pairing.createNonce();
    fakeNow += 60_001;
    const expiredRes = await fetch(`${baseUrl}/pair/redeem`, {
      method: 'POST',
      headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nonce: expiring.nonce }),
    });
    expect(expiredRes.status).toBe(401);
    const expiredJson = (await expiredRes.json()) as { ok: boolean; error: string };
    expect(expiredJson.error).toMatch(/expired/i);
  });
});

describe('persistent --daemon mode & Streamable HTTP /mcp round-trip', () => {
  it('stays running without stdin, enforces /mcp auth & origin, and serves concurrent StreamableHTTP clients', async () => {
    const dir = makeTempDir();
    const { config } = loadOrCreateConfig(dir);
    const port = 48100 + Math.floor(Math.random() * 800);
    const cliPath = path.resolve(import.meta.dirname, '../dist/cli.js');
    const baseUrl = `http://127.0.0.1:${port}`;

    // Spawn --daemon with stdin closed/ignored (like systemd /dev/null)
    const daemon = spawn(process.execPath, [cliPath, '--daemon', '--port', String(port)], {
      env: {
        ...process.env,
        PIN_TO_PROMPT_DIR: dir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderrText = '';
    daemon.stderr?.on('data', (chunk: Buffer) => {
      stderrText += chunk.toString('utf8');
    });

    const waitUntilReady = async () => {
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        if (daemon.exitCode !== null) {
          throw new Error(`Daemon exited early (${daemon.exitCode}): ${stderrText}`);
        }
        try {
          const res = await fetch(`${baseUrl}/health`, {
            headers: { Authorization: `Bearer ${config.token}` },
          });
          if (res.ok) return;
        } catch {
          // still starting
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`Daemon did not become ready in time: ${stderrText}`);
    };

    try {
      await waitUntilReady();

      // Missing or invalid auth on /mcp is rejected with 401
      const unauthMcp = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      expect(unauthMcp.status).toBe(401);

      const badAuthMcp = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer wrong-token',
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      expect(badAuthMcp.status).toBe(401);

      // Arbitrary external browser Origin on /mcp is rejected with 403
      const evilOriginMcp = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          Authorization: `Bearer ${config.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      expect(evilOriginMcp.status).toBe(403);

      // Post pins + annotated PNG to the daemon's extension bridge
      const postRes = await fetch(`${baseUrl}/pins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pin-Token': config.token,
        },
        body: JSON.stringify(sampleSubmission()),
      });
      expect(postRes.status).toBe(201);

      // Connect two concurrent Streamable HTTP MCP clients (Bearer token + X-Pin-Token)
      const clientA = new Client({ name: 'streamable-client-a', version: '1.0.0' });
      const clientB = new Client({ name: 'streamable-client-b', version: '1.0.0' });
      const transportA = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: {
          headers: { Authorization: `Bearer ${config.token}` },
        },
      });
      const transportB = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: {
          headers: { 'X-Pin-Token': config.token },
        },
      });

      await Promise.all([clientA.connect(transportA), clientB.connect(transportB)]);

      try {
        const [toolsA, toolsB] = await Promise.all([clientA.listTools(), clientB.listTools()]);
        expect(toolsA.tools.map((t) => t.name).sort()).toEqual(['clear_pins', 'get_pins', 'resolve_pins']);
        expect(toolsB.tools.map((t) => t.name).sort()).toEqual(['clear_pins', 'get_pins', 'resolve_pins']);

        const getResult = await clientA.callTool({
          name: 'get_pins',
          arguments: { status: 'open', includeScreenshot: true },
        });
        const content = getResult.content as Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
        expect(content).toHaveLength(2);
        expect(content[0].type).toBe('text');
        expect(content[0].text).toContain('Align CTA button vertically with heading');
        expect(content[0].text).toContain('BillingHeader');
        expect(content[1]).toEqual({
          type: 'image',
          data: SAMPLE_PNG_BASE64,
          mimeType: 'image/png',
        });

        const resolveResult = await clientB.callTool({
          name: 'resolve_pins',
          arguments: { pinIds: ['pin-1'], resolution: 'Fixed via Streamable HTTP MCP' },
        });
        const resolveText = (resolveResult.content as Array<{ text?: string }>)[0]?.text || '';
        expect(resolveText).toContain('Resolved 1 pin');

        const afterHealth = await fetch(`${baseUrl}/health`, {
          headers: { 'X-Pin-Token': config.token },
        });
        const stats = (await afterHealth.json()) as { openCount: number; resolvedCount: number };
        expect(stats.openCount).toBe(1);
        expect(stats.resolvedCount).toBe(1);
      } finally {
        await Promise.all([clientA.close(), clientB.close()]);
      }
    } finally {
      if (daemon.exitCode === null) {
        const exited = new Promise<number | null>((resolve) => {
          daemon.once('exit', (code) => resolve(code));
        });
        daemon.kill('SIGTERM');
        const code = await exited;
        expect(code).toBe(0);
      }
    }
  });
});
