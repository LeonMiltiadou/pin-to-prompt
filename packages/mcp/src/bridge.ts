import crypto from 'node:crypto';
import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { BRIDGE_HOST, SERVER_VERSION, verifyToken } from './config.js';
import { PairingManager, renderPairingPageHtml } from './pairing.js';
import { createPinMcpServer } from './server.js';
import type { PinStore } from './store.js';
import type { PinStatus, PinSubmissionInput } from './types.js';

const MAX_BODY_BYTES = 24 * 1024 * 1024; // 24 MB ceiling for JSON + base64 PNG
const IDENTIFY_CHALLENGE_RE = /^[a-f0-9]{16,128}$/i;

export function computeIdentifyProof(token: string, challenge: string): string {
  return crypto.createHmac('sha256', token).update(`pin-to-prompt-identify:${challenge}`).digest('hex');
}

export interface BridgeHandle {
  mode: 'owner' | 'shared' | 'port-conflict';
  port: number;
  host: string;
  pairing?: PairingManager;
  close: () => Promise<void>;
}

export interface StartBridgeOptions {
  store: PinStore;
  token: string;
  port: number;
  host?: string;
  pairing?: PairingManager;
}

export function isExtensionOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  return origin.startsWith('chrome-extension://') || origin.startsWith('moz-extension://');
}

export function isLocalhostOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
  } catch {
    return false;
  }
}

export function isExactBridgeOrigin(origin: string | undefined, port: number): boolean {
  if (!origin) return false;
  return origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return isExtensionOrigin(origin);
}

export function isAllowedMcpOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return isExtensionOrigin(origin) || isLocalhostOrigin(origin);
}

export function isAllowedPairRedeemOrigin(origin: string | undefined, port: number): boolean {
  if (!origin) return false;
  return isExtensionOrigin(origin) || isExactBridgeOrigin(origin, port);
}

export function extractAuthToken(req: http.IncomingMessage): string | undefined {
  const pinHeader = Array.isArray(req.headers['x-pin-token'])
    ? req.headers['x-pin-token'][0]
    : req.headers['x-pin-token'];
  if (typeof pinHeader === 'string' && pinHeader.trim()) {
    return pinHeader.trim();
  }

  const authHeader = Array.isArray(req.headers.authorization)
    ? req.headers.authorization[0]
    : req.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }

  return undefined;
}

function setCorsHeaders(
  res: http.ServerResponse,
  origin: string | undefined,
  allowOriginCheck: (o: string | undefined) => boolean,
): void {
  if (origin && allowOriginCheck(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, X-Pin-Token, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
    );
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  }
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
  origin?: string,
  allowOriginCheck: (o: string | undefined) => boolean = isAllowedOrigin,
): void {
  setCorsHeaders(res, origin, allowOriginCheck);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        reject(new HttpError(413, 'Request body exceeds maximum size'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch {
        reject(new HttpError(400, 'Invalid JSON body'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export interface BridgeServerContext {
  server: http.Server;
  pairing: PairingManager;
  closeTransports: () => Promise<void>;
}

export function createBridgeServerContext(options: {
  store: PinStore;
  token: string;
  port: number;
  host?: string;
  pairing?: PairingManager;
}): BridgeServerContext {
  const { store, token } = options;
  const host = options.host || BRIDGE_HOST;
  const pairing = options.pairing ?? new PairingManager();
  const activeTransports = new Set<StreamableHTTPServerTransport>();

  const server = http.createServer(async (req, res) => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : options.port;
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    let reqUrl: URL;
    try {
      reqUrl = new URL(req.url || '/', `http://${host}:${actualPort}`);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid request target' });
      return;
    }
    const pathname = reqUrl.pathname;
    const bridgeUrl = `http://${host}:${actualPort}`;

    // Cryptographic listener identity check so local CLI clients verify the bridge before sending X-Pin-Token
    if (pathname === '/identify' && req.method === 'GET') {
      if (!isAllowedOrigin(origin)) {
        res.statusCode = 403;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
        return;
      }
      const challenge = reqUrl.searchParams.get('challenge') || '';
      if (!IDENTIFY_CHALLENGE_RE.test(challenge)) {
        sendJson(res, 400, { ok: false, error: 'Invalid challenge' }, origin);
        return;
      }
      sendJson(
        res,
        200,
        {
          ok: true,
          service: 'pin-to-prompt-mcp',
          proof: computeIdentifyProof(token, challenge),
        },
        origin,
      );
      return;
    }

    // Route-specific origin rules
    if (pathname === '/pair' && req.method === 'GET') {
      if (origin && !isLocalhostOrigin(origin)) {
        sendJson(res, 403, { ok: false, error: 'Origin not allowed' });
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
      );
      res.end(renderPairingPageHtml(bridgeUrl));
      return;
    }

    if (pathname === '/pair/redeem') {
      const checkPairOrigin = (o: string | undefined) => isAllowedPairRedeemOrigin(o, actualPort);
      if (!checkPairOrigin(origin)) {
        res.statusCode = 403;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Origin not allowed for pairing' }));
        return;
      }

      if (req.method === 'OPTIONS') {
        setCorsHeaders(res, origin, checkPairOrigin);
        res.statusCode = 204;
        res.end();
        return;
      }

      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed' }, origin, checkPairOrigin);
        return;
      }

      try {
        const body = (await readJsonBody(req)) as { nonce?: string };
        const result = pairing.redeemNonce(body?.nonce);
        if (!result.ok) {
          const message =
            result.reason === 'expired'
              ? 'Pairing link expired. Run `pin-to-prompt-mcp pair` again.'
              : 'Invalid or already used pairing link.';
          sendJson(res, 401, { ok: false, error: message }, origin, checkPairOrigin);
          return;
        }

        sendJson(
          res,
          200,
          {
            ok: true,
            token,
            bridgeUrl,
          },
          origin,
          checkPairOrigin,
        );
      } catch (err: unknown) {
        if (err instanceof HttpError) {
          sendJson(res, err.statusCode, { ok: false, error: err.message }, origin, checkPairOrigin);
          return;
        }
        sendJson(res, 400, { ok: false, error: 'Invalid pairing request' }, origin, checkPairOrigin);
      }
      return;
    }

    if (pathname === '/mcp') {
      if (!isAllowedMcpOrigin(origin)) {
        res.statusCode = 403;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
        return;
      }

      if (req.method === 'OPTIONS') {
        setCorsHeaders(res, origin, isAllowedMcpOrigin);
        res.statusCode = 204;
        res.end();
        return;
      }

      const providedToken = extractAuthToken(req);
      if (!verifyToken(token, providedToken)) {
        sendJson(
          res,
          401,
          { ok: false, error: 'Invalid or missing X-Pin-Token or Authorization Bearer token' },
          origin,
          isAllowedMcpOrigin,
        );
        return;
      }

      setCorsHeaders(res, origin, isAllowedMcpOrigin);

      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Allow', 'POST');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Method not allowed.',
            },
            id: null,
          }),
        );
        return;
      }

      const mcpServer = createPinMcpServer(store);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      activeTransports.add(transport);

      let cleanedUp = false;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        activeTransports.delete(transport);
        void transport.close().catch(() => {});
        void mcpServer.close().catch(() => {});
      };

      res.once('close', cleanup);

      try {
        await mcpServer.connect(transport);
        await transport.handleRequest(req, res);
      } catch (err: unknown) {
        cleanup();
        if (!res.headersSent) {
          sendJson(
            res,
            500,
            {
              jsonrpc: '2.0',
              error: {
                code: -32603,
                message: err instanceof Error ? err.message : 'Internal server error',
              },
              id: null,
            },
            origin,
            isAllowedMcpOrigin,
          );
        }
      }
      return;
    }

    // All remaining bridge endpoints: block web origins outright before doing anything else
    if (!isAllowedOrigin(origin)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
      return;
    }

    if (req.method === 'OPTIONS') {
      setCorsHeaders(res, origin, isAllowedOrigin);
      res.statusCode = 204;
      res.end();
      return;
    }

    const providedToken = extractAuthToken(req);
    if (!verifyToken(token, providedToken)) {
      sendJson(res, 401, { ok: false, error: 'Invalid or missing X-Pin-Token header' }, origin);
      return;
    }

    try {
      if (req.method === 'GET' && pathname === '/health') {
        const stats = store.getStats();
        sendJson(
          res,
          200,
          {
            ok: true,
            service: 'pin-to-prompt-mcp',
            version: SERVER_VERSION,
            port: actualPort,
            ...stats,
          },
          origin,
        );
        return;
      }

      if (req.method === 'POST' && pathname === '/pair/create') {
        const created = pairing.createNonce();
        sendJson(
          res,
          201,
          {
            ok: true,
            nonce: created.nonce,
            pairUrl: `${bridgeUrl}/pair#${created.nonce}`,
            expiresInMs: created.expiresInMs,
          },
          origin,
        );
        return;
      }

      if (req.method === 'GET' && pathname === '/pins') {
        const statusParam = reqUrl.searchParams.get('status') || 'all';
        const status: PinStatus | 'all' =
          statusParam === 'open' || statusParam === 'resolved' || statusParam === 'all' ? statusParam : 'all';
        const urlFilter = reqUrl.searchParams.get('url') || undefined;
        const { pins } = store.getPins({ status, url: urlFilter });
        sendJson(res, 200, { ok: true, pins }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/pins') {
        const body = (await readJsonBody(req)) as PinSubmissionInput;
        const result = store.addSubmission(body);
        sendJson(
          res,
          201,
          {
            ok: true,
            captureId: result.captureId,
            count: result.pins.length,
            pins: result.pins,
          },
          origin,
        );
        return;
      }

      if (req.method === 'POST' && pathname === '/pins/resolve') {
        const body = (await readJsonBody(req)) as { pinIds?: string[]; all?: boolean; resolution?: string };
        const result = store.resolvePins({
          pinIds: Array.isArray(body?.pinIds) ? body.pinIds : undefined,
          all: Boolean(body?.all),
          resolution: typeof body?.resolution === 'string' ? body.resolution : undefined,
        });
        sendJson(res, 200, { ok: true, ...result }, origin);
        return;
      }

      if (req.method === 'DELETE' && pathname === '/pins') {
        const result = store.clearPins();
        sendJson(res, 200, { ok: true, ...result }, origin);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' }, origin);
    } catch (err: unknown) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { ok: false, error: err.message }, origin);
        return;
      }
      const message = err instanceof Error ? err.message : 'Internal server error';
      sendJson(res, 400, { ok: false, error: message }, origin);
    }
  });

  const closeTransports = async () => {
    const closing = Array.from(activeTransports).map((t) => t.close().catch(() => {}));
    activeTransports.clear();
    await Promise.all(closing);
  };

  return { server, pairing, closeTransports };
}

export function createBridgeServer(options: {
  store: PinStore;
  token: string;
  port: number;
  host?: string;
  pairing?: PairingManager;
}): http.Server {
  return createBridgeServerContext(options).server;
}

export async function probeExistingBridge(host: string, port: number, token: string): Promise<boolean> {
  const challenge = crypto.randomBytes(16).toString('hex');
  const expectedProof = computeIdentifyProof(token, challenge);

  return new Promise((resolve) => {
    const req = http.request(
      {
        host,
        port,
        path: `/identify?challenge=${encodeURIComponent(challenge)}`,
        method: 'GET',
        timeout: 1500,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(false);
            return;
          }
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              ok?: boolean;
              service?: string;
              proof?: string;
            };
            if (!parsed.ok || parsed.service !== 'pin-to-prompt-mcp' || typeof parsed.proof !== 'string') {
              resolve(false);
              return;
            }
            const a = Buffer.from(expectedProof, 'utf8');
            const b = Buffer.from(parsed.proof, 'utf8');
            resolve(a.length === b.length && crypto.timingSafeEqual(a, b));
          } catch {
            resolve(false);
          }
        });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

export async function requestPairNonceFromRunningBridge(
  host: string,
  port: number,
  token: string,
): Promise<{ ok: true; nonce: string; pairUrl: string; expiresInMs: number } | { ok: false }> {
  // Never transmit X-Pin-Token until the listener cryptographically proves it holds the user's token
  const verified = await probeExistingBridge(host, port, token);
  if (!verified) {
    return { ok: false };
  }

  return new Promise((resolve) => {
    const req = http.request(
      {
        host,
        port,
        path: '/pair/create',
        method: 'POST',
        headers: {
          'X-Pin-Token': token,
          'Content-Type': 'application/json',
        },
        timeout: 1500,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          if (res.statusCode !== 201 && res.statusCode !== 200) {
            resolve({ ok: false });
            return;
          }
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              ok?: boolean;
              nonce?: string;
              pairUrl?: string;
              expiresInMs?: number;
            };
            if (parsed.ok && typeof parsed.nonce === 'string' && typeof parsed.pairUrl === 'string') {
              resolve({
                ok: true,
                nonce: parsed.nonce,
                pairUrl: parsed.pairUrl,
                expiresInMs: Number(parsed.expiresInMs) || 60_000,
              });
              return;
            }
          } catch {
            // ignore
          }
          resolve({ ok: false });
        });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false });
    });
    req.on('error', () => resolve({ ok: false }));
    req.end('{}');
  });
}

export async function startBridge(options: StartBridgeOptions): Promise<BridgeHandle> {
  const host = options.host || BRIDGE_HOST;
  const ctx = createBridgeServerContext({
    store: options.store,
    token: options.token,
    port: options.port,
    host,
    pairing: options.pairing,
  });

  return new Promise((resolve, reject) => {
    const onError = async (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        const alreadyRunning = await probeExistingBridge(host, options.port, options.token);
        resolve({
          mode: alreadyRunning ? 'shared' : 'port-conflict',
          port: options.port,
          host,
          close: async () => {},
        });
        return;
      }
      reject(err);
    };

    ctx.server.once('error', onError);
    ctx.server.listen(options.port, host, () => {
      ctx.server.removeListener('error', onError);
      const address = ctx.server.address();
      const boundPort = typeof address === 'object' && address ? address.port : options.port;
      resolve({
        mode: 'owner',
        port: boundPort,
        host,
        pairing: ctx.pairing,
        close: async () => {
          await ctx.closeTransports();
          await new Promise<void>((done, fail) => {
            ctx.server.close((closeErr) => (closeErr ? fail(closeErr) : done()));
            if (typeof ctx.server.closeAllConnections === 'function') {
              ctx.server.closeAllConnections();
            }
          });
        },
      });
    });
  });
}
