import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDirectories, getRuntimePaths } from './config.js';
import type {
  CaptureRecord,
  ConsoleErrorEntry,
  PinRecord,
  PinStatus,
  PinStoreData,
  PinSubmissionInput,
  RuntimePaths,
} from './types.js';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_CAPTURE_BYTES = 18 * 1024 * 1024; // 18 MB decoded PNG ceiling
const LOCK_RETRY_MS = 20;
const LOCK_TIMEOUT_MS = 4000;
const STALE_LOCK_MS = 15000;

function createEmptyStore(): PinStoreData {
  return {
    version: 1,
    pins: [],
    captures: {},
  };
}

export class PinStore {
  public readonly paths: RuntimePaths;

  constructor(overrideDir?: string) {
    this.paths = getRuntimePaths(overrideDir);
    ensureDirectories(this.paths);
  }

  private withLock<T>(fn: () => T): T {
    ensureDirectories(this.paths);
    const deadline = Date.now() + LOCK_TIMEOUT_MS;
    let lockFd: number | null = null;

    while (lockFd === null) {
      try {
        lockFd = fs.openSync(this.paths.lockPath, 'wx', 0o600);
        fs.writeFileSync(lockFd, `${process.pid}\n`);
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'EEXIST') {
          throw err;
        }
        // Check for stale lock from a crashed process
        try {
          const stat = fs.statSync(this.paths.lockPath);
          if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
            fs.unlinkSync(this.paths.lockPath);
            continue;
          }
        } catch {
          continue;
        }
        if (Date.now() >= deadline) {
          throw new Error('Timed out waiting for Pin-to-Prompt store lock');
        }
        // Short synchronous backoff
        const waitUntil = Date.now() + LOCK_RETRY_MS;
        while (Date.now() < waitUntil) {
          // spin briefly
        }
      }
    }

    try {
      return fn();
    } finally {
      try {
        fs.closeSync(lockFd);
      } catch {
        // ignore
      }
      try {
        fs.unlinkSync(this.paths.lockPath);
      } catch {
        // ignore
      }
    }
  }

  public readStore(): PinStoreData {
    ensureDirectories(this.paths);
    if (!fs.existsSync(this.paths.storePath)) {
      return createEmptyStore();
    }
    try {
      const raw = fs.readFileSync(this.paths.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PinStoreData>;
      if (parsed && Array.isArray(parsed.pins) && parsed.captures && typeof parsed.captures === 'object') {
        return {
          version: 1,
          pins: parsed.pins,
          captures: parsed.captures as Record<string, CaptureRecord>,
        };
      }
    } catch {
      // Fall back to empty store if corrupted
    }
    return createEmptyStore();
  }

  private writeStoreAtomic(data: PinStoreData): void {
    ensureDirectories(this.paths);
    const tmpPath = `${this.paths.storePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.paths.storePath);
  }

  public addSubmission(input: PinSubmissionInput): { pins: PinRecord[]; captureId?: string } {
    if (!input || typeof input.url !== 'string' || !Array.isArray(input.pins) || input.pins.length === 0) {
      throw new Error('Submission must include a url and at least one pin');
    }

    const now = new Date().toISOString();
    let captureId: string | undefined;
    let captureRecord: CaptureRecord | undefined;

    if (input.screenshotDataUrl) {
      const pngBuffer = decodePngDataUrl(input.screenshotDataUrl);
      captureId = `cap_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const fileName = `${captureId}.png`;
      const fullPath = path.join(this.paths.capturesDir, fileName);
      ensureDirectories(this.paths);
      fs.writeFileSync(fullPath, pngBuffer, { mode: 0o600 });
      captureRecord = {
        id: captureId,
        url: input.url,
        title: input.title || '',
        createdAt: now,
        fileName,
        mimeType: 'image/png',
      };
    }

    const consoleErrors: ConsoleErrorEntry[] = Array.isArray(input.consoleErrors)
      ? input.consoleErrors.slice(-20).map((entry) => ({
          type: entry.type === 'unhandledrejection' ? 'unhandledrejection' : 'error',
          message: String(entry.message ?? '').slice(0, 500),
          timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : now,
        }))
      : [];

    const createdPins: PinRecord[] = input.pins.map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `pin_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      number: typeof item.number === 'number' && Number.isFinite(item.number) ? item.number : idx + 1,
      note: String(item.note ?? '').trim(),
      status: 'open',
      createdAt: now,
      url: input.url,
      title: input.title || '',
      viewport: {
        width: Number(input.viewport?.width) || 0,
        height: Number(input.viewport?.height) || 0,
        dpr: Number(input.viewport?.dpr) || 1,
      },
      element: item.element,
      consoleErrors,
      ...(captureId ? { captureId } : {}),
    }));

    this.withLock(() => {
      const store = this.readStore();
      if (captureRecord && captureId) {
        store.captures[captureId] = captureRecord;
      }

      // Replace existing pins with the same id so re-sending updated pins from the same tab stays clean
      const incomingIds = new Set(createdPins.map((p) => p.id));
      const keptPins = store.pins.filter((p) => !incomingIds.has(p.id));
      store.pins = [...keptPins, ...createdPins];

      // Prune captures no longer referenced by any pin
      const referencedCaptures = new Set(store.pins.map((p) => p.captureId).filter(Boolean));
      for (const [id, rec] of Object.entries(store.captures)) {
        if (!referencedCaptures.has(id)) {
          delete store.captures[id];
          const oldFile = path.join(this.paths.capturesDir, rec.fileName);
          try {
            if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
          } catch {
            // ignore
          }
        }
      }

      this.writeStoreAtomic(store);
    });

    return { pins: createdPins, captureId };
  }

  public getPins(filter: { status?: PinStatus | 'all'; url?: string } = {}): {
    pins: PinRecord[];
    captures: CaptureRecord[];
  } {
    const store = this.readStore();
    const statusFilter = filter.status ?? 'open';
    const urlFilter = filter.url?.trim().toLowerCase();

    const pins = store.pins.filter((pin) => {
      if (statusFilter !== 'all' && pin.status !== statusFilter) {
        return false;
      }
      if (urlFilter && !pin.url.toLowerCase().includes(urlFilter)) {
        return false;
      }
      return true;
    });

    const seenCaptureIds = new Set<string>();
    const captures: CaptureRecord[] = [];
    for (const pin of pins) {
      if (pin.captureId && !seenCaptureIds.has(pin.captureId)) {
        const rec = store.captures[pin.captureId];
        if (rec) {
          seenCaptureIds.add(pin.captureId);
          captures.push(rec);
        }
      }
    }

    // Newest captures first
    captures.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { pins, captures };
  }

  public readCaptureBase64(capture: CaptureRecord): string | null {
    const filePath = path.join(this.paths.capturesDir, path.basename(capture.fileName));
    if (!fs.existsSync(filePath)) return null;
    try {
      const buf = fs.readFileSync(filePath);
      return buf.toString('base64');
    } catch {
      return null;
    }
  }

  public resolvePins(options: { pinIds?: string[]; all?: boolean; resolution?: string }): {
    resolvedIds: string[];
    remainingOpen: number;
  } {
    const now = new Date().toISOString();
    const resolutionText = options.resolution?.trim() || undefined;
    const idSet = options.pinIds ? new Set(options.pinIds) : null;

    if (!options.all && (!idSet || idSet.size === 0)) {
      throw new Error('Provide pinIds or set all: true');
    }

    return this.withLock(() => {
      const store = this.readStore();
      const resolvedIds: string[] = [];

      for (const pin of store.pins) {
        if (pin.status !== 'open') continue;
        if (options.all || (idSet && idSet.has(pin.id))) {
          pin.status = 'resolved';
          pin.resolvedAt = now;
          if (resolutionText) {
            pin.resolution = resolutionText;
          }
          resolvedIds.push(pin.id);
        }
      }

      this.writeStoreAtomic(store);
      const remainingOpen = store.pins.filter((p) => p.status === 'open').length;
      return { resolvedIds, remainingOpen };
    });
  }

  public clearPins(): { clearedPins: number; clearedCaptures: number } {
    return this.withLock(() => {
      const store = this.readStore();
      const clearedPins = store.pins.length;
      const clearedCaptures = Object.keys(store.captures).length;

      // Remove all files inside capturesDir
      try {
        if (fs.existsSync(this.paths.capturesDir)) {
          for (const entry of fs.readdirSync(this.paths.capturesDir)) {
            if (entry.endsWith('.png')) {
              try {
                fs.unlinkSync(path.join(this.paths.capturesDir, entry));
              } catch {
                // ignore
              }
            }
          }
        }
      } catch {
        // ignore
      }

      this.writeStoreAtomic(createEmptyStore());
      return { clearedPins, clearedCaptures };
    });
  }

  public getStats(): { openCount: number; resolvedCount: number; totalCount: number } {
    const store = this.readStore();
    let openCount = 0;
    let resolvedCount = 0;
    for (const pin of store.pins) {
      if (pin.status === 'open') openCount += 1;
      else resolvedCount += 1;
    }
    return { openCount, resolvedCount, totalCount: store.pins.length };
  }
}

export function decodePngDataUrl(dataUrl: string): Buffer {
  const prefix = 'data:image/png;base64,';
  const trimmed = dataUrl.trim();
  const base64 = trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed;
  const buf = Buffer.from(base64, 'base64');
  if (buf.length < PNG_MAGIC.length || !buf.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    throw new Error('Invalid PNG screenshot payload');
  }
  if (buf.length > MAX_CAPTURE_BYTES) {
    throw new Error('Screenshot payload exceeds maximum allowed size');
  }
  return buf;
}
