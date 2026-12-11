import http from 'node:http';
import { BRIDGE_HOST, SERVER_VERSION, verifyToken } from './config.js';
import type { PinStore } from './store.js';
import type { PinStatus, PinSubmissionInput } from './types.js';

const MAX_BODY_BYTES = 24 * 1024 * 1024; // 24 MB ceiling for JSON + base64 PNG

export interface BridgeHandle {
  mode: 'owner' | 'shared' | 'port-conflict';
  port: number;
  host: string;
  close: () => Promise<void>;
}

export interface StartBridgeOptions {
  store: PinStore;
  token: string;
  port: number;
  host?: string;
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return origin.startsWith('chrome-extension://') || origin.startsWith('moz-extension://');
}

function setCorsHeaders(res: http.ServerResponse, origin: string | undefined): void {
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Pin-Token');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  }
}

function sendJson(res: http.ServerResponse, statusCode: number, body: unknown, origin?: string): void {
  setCorsHeaders(res, origin);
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

export function createBridgeServer(options: { store: PinStore; token: string; port: number }): http.Server {
  const { store, token } = options;

  return http.createServer(async (req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    // Block cross-origin web pages outright before doing anything else
    if (!isAllowedOrigin(origin)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
      return;
    }

    if (req.method === 'OPTIONS') {
      setCorsHeaders(res, origin);
      res.statusCode = 204;
      res.end();
      return;
    }

    const providedToken = Array.isArray(req.headers['x-pin-token'])
      ? req.headers['x-pin-token'][0]
      : req.headers['x-pin-token'];

    if (!verifyToken(token, providedToken)) {
      sendJson(res, 401, { ok: false, error: 'Invalid or missing X-Pin-Token header' }, origin);
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${BRIDGE_HOST}:${options.port}`);
    const pathname = reqUrl.pathname;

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
            port: options.port,
            ...stats,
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
}

async function probeExistingBridge(host: string, port: number, token: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request(
      {
        host,
        port,
        path: '/health',
        method: 'GET',
        headers: { 'X-Pin-Token': token },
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
            };
            resolve(Boolean(parsed.ok && parsed.service === 'pin-to-prompt-mcp'));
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

export async function startBridge(options: StartBridgeOptions): Promise<BridgeHandle> {
  const host = options.host || BRIDGE_HOST;
  const server = createBridgeServer({
    store: options.store,
    token: options.token,
    port: options.port,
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

    server.once('error', onError);
    server.listen(options.port, host, () => {
      server.removeListener('error', onError);
      const address = server.address();
      const boundPort = typeof address === 'object' && address ? address.port : options.port;
      resolve({
        mode: 'owner',
        port: boundPort,
        host,
        close: () =>
          new Promise<void>((done, fail) => {
            server.close((closeErr) => (closeErr ? fail(closeErr) : done()));
          }),
      });
    });
  });
}
