import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDirectories, getRuntimePaths } from './config.js';
import type {
  BatchRecord,
  BatchSummary,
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

export function normalizeBatchId(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const match = /^#?(\d+)$/.exec(trimmed);
  if (!match) return trimmed;
  const num = Number.parseInt(match[1], 10);
  if (!Number.isFinite(num) || num < 0) return trimmed;
  return `#${num}`;
}

export function parseBatchNumber(batchId: string | undefined): number {
  const normalized = normalizeBatchId(batchId);
  if (!normalized) return 0;
  const match = /^#(\d+)$/.exec(normalized);
  return match ? Number.parseInt(match[1], 10) : 0;
}

export function extractOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

export function getEffectiveBatchKey(pin: PinRecord): string {
  return normalizeBatchId(pin.batchId) ?? `legacy:${extractOrigin(pin.url)}`;
}

function createEmptyStore(nextBatchNumber = 1): PinStoreData {
  return {
    version: 1,
    nextBatchNumber: Math.max(1, Math.floor(nextBatchNumber)),
    batches: {},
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
        const batches: Record<string, BatchRecord> =
          parsed.batches && typeof parsed.batches === 'object'
            ? (parsed.batches as Record<string, BatchRecord>)
            : {};

        let maxBatchNum = 0;
        for (const rec of Object.values(batches)) {
          if (typeof rec?.number === 'number' && Number.isFinite(rec.number) && rec.number > maxBatchNum) {
            maxBatchNum = rec.number;
          }
        }
        for (const pin of parsed.pins) {
          const pinNum = parseBatchNumber(pin.batchId);
          if (pinNum > maxBatchNum) {
            maxBatchNum = pinNum;
          }
        }

        const parsedNext =
          typeof parsed.nextBatchNumber === 'number' &&
          Number.isInteger(parsed.nextBatchNumber) &&
          parsed.nextBatchNumber >= 1
            ? parsed.nextBatchNumber
            : 1;

        return {
          version: 1,
          nextBatchNumber: Math.max(parsedNext, maxBatchNum + 1),
          batches,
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

  private pruneUnreferencedAssets(store: PinStoreData): number {
    let prunedCaptures = 0;
    const referencedCaptures = new Set(store.pins.map((p) => p.captureId).filter(Boolean));
    for (const [id, rec] of Object.entries(store.captures)) {
      if (!referencedCaptures.has(id)) {
        delete store.captures[id];
        prunedCaptures += 1;
        const oldFile = path.join(this.paths.capturesDir, path.basename(rec.fileName));
        try {
          if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
        } catch {
          // ignore
        }
      }
    }

    const referencedBatches = new Set(
      store.pins.map((p) => normalizeBatchId(p.batchId)).filter((id): id is string => Boolean(id)),
    );
    for (const id of Object.keys(store.batches)) {
      if (!referencedBatches.has(normalizeBatchId(id) || id)) {
        delete store.batches[id];
      }
    }

    return prunedCaptures;
  }

  public addSubmission(input: PinSubmissionInput): {
    batch: BatchRecord;
    batchId: string;
    origin: string;
    pins: PinRecord[];
    captureId?: string;
  } {
    if (!input || typeof input.url !== 'string' || !Array.isArray(input.pins) || input.pins.length === 0) {
      throw new Error('Submission must include a url and at least one pin');
    }

    const now = new Date().toISOString();
    const origin = extractOrigin(input.url);
    const targetId = typeof input.targetId === 'string' && input.targetId.trim() ? input.targetId.trim() : undefined;
    const targetName =
      typeof input.targetName === 'string' && input.targetName.trim() ? input.targetName.trim() : undefined;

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

    const created = this.withLock(() => {
      const store = this.readStore();
      const batchNumber = store.nextBatchNumber;
      const batchId = `#${batchNumber}`;
      store.nextBatchNumber = batchNumber + 1;

      const batch: BatchRecord = {
        id: batchId,
        number: batchNumber,
        origin,
        url: input.url,
        title: input.title || '',
        createdAt: now,
        ...(captureId ? { captureId } : {}),
        ...(targetId ? { targetId } : {}),
        ...(targetName ? { targetName } : {}),
      };

      const existingPinIds = new Set(store.pins.map((p) => p.id));
      const createdPins: PinRecord[] = input.pins.map((item, idx) => {
        const requestedId =
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `pin_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        // Never steal or overwrite pin IDs that belong to earlier batches
        let uniqueId = requestedId;
        if (existingPinIds.has(uniqueId)) {
          uniqueId = `${requestedId}_b${batchNumber}`;
          while (existingPinIds.has(uniqueId)) {
            uniqueId = `${requestedId}_b${batchNumber}_${crypto.randomBytes(2).toString('hex')}`;
          }
        }
        existingPinIds.add(uniqueId);

        return {
          id: uniqueId,
          batchId,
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
        };
      });

      if (captureRecord && captureId) {
        store.captures[captureId] = captureRecord;
      }
      store.batches[batchId] = batch;
      store.pins = [...store.pins, ...createdPins];

      this.pruneUnreferencedAssets(store);
      this.writeStoreAtomic(store);

      return { batch, batchId, origin, pins: createdPins, captureId };
    });

    return created;
  }

  public getPins(filter: { status?: PinStatus | 'all'; url?: string; batchId?: string } = {}): {
    pins: PinRecord[];
    captures: CaptureRecord[];
    batches: Record<string, BatchRecord>;
  } {
    const store = this.readStore();
    const statusFilter = filter.status ?? 'open';
    const urlFilter = filter.url?.trim().toLowerCase();
    const batchFilter = normalizeBatchId(filter.batchId);

    const pins = store.pins.filter((pin) => {
      if (statusFilter !== 'all' && pin.status !== statusFilter) {
        return false;
      }
      if (urlFilter && !pin.url.toLowerCase().includes(urlFilter)) {
        return false;
      }
      if (batchFilter && getEffectiveBatchKey(pin) !== batchFilter) {
        return false;
      }
      return true;
    });

    const seenCaptureIds = new Set<string>();
    const captures: CaptureRecord[] = [];
    const batches: Record<string, BatchRecord> = {};

    for (const pin of pins) {
      const normalizedPinBatch = normalizeBatchId(pin.batchId);
      if (normalizedPinBatch && store.batches[normalizedPinBatch]) {
        batches[normalizedPinBatch] = store.batches[normalizedPinBatch];
      }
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

    return { pins, captures, batches };
  }

  public getBatchSummaries(status: PinStatus | 'all' = 'open'): BatchSummary[] {
    const store = this.readStore();
    const grouped = new Map<string, PinRecord[]>();

    for (const pin of store.pins) {
      const key = getEffectiveBatchKey(pin);
      const list = grouped.get(key) ?? [];
      list.push(pin);
      grouped.set(key, list);
    }

    const summaries: BatchSummary[] = [];
    for (const [key, pins] of grouped.entries()) {
      const openPins = pins
        .filter((p) => p.status === 'open')
        .sort((a, b) => a.number - b.number || a.createdAt.localeCompare(b.createdAt));
      const resolvedCount = pins.length - openPins.length;

      if (status === 'open' && openPins.length === 0) continue;
      if (status === 'resolved' && resolvedCount === 0) continue;

      const batchRec = store.batches[key];
      const sample = openPins[0] ?? pins[0];
      const previewSource = openPins[0]?.note || pins[0]?.note || '';
      const trimmedPreview = previewSource.trim();
      const previewNote =
        trimmedPreview.length > 120 ? `${trimmedPreview.slice(0, 117)}...` : trimmedPreview || '(no note)';

      summaries.push({
        id: batchRec?.id ?? key,
        number: batchRec?.number ?? parseBatchNumber(key),
        origin: batchRec?.origin ?? extractOrigin(sample.url),
        url: batchRec?.url ?? sample.url,
        title: batchRec?.title ?? sample.title,
        createdAt: batchRec?.createdAt ?? sample.createdAt,
        openCount: openPins.length,
        resolvedCount,
        totalCount: pins.length,
        previewNote,
        ...(batchRec?.targetId ? { targetId: batchRec.targetId } : {}),
        ...(batchRec?.targetName ? { targetName: batchRec.targetName } : {}),
      });
    }

    summaries.sort((a, b) => b.number - a.number || b.createdAt.localeCompare(a.createdAt));
    return summaries;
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

  public resolvePins(options: {
    batchId?: string;
    pinIds?: string[];
    all?: boolean;
    resolution?: string;
  }): {
    resolvedIds: string[];
    remainingOpen: number;
    batchId?: string;
  } {
    const now = new Date().toISOString();
    const resolutionText = options.resolution?.trim() || undefined;
    const batchId = normalizeBatchId(options.batchId);
    const idSet = options.pinIds && options.pinIds.length > 0 ? new Set(options.pinIds) : null;

    if (options.all && (batchId || idSet)) {
      throw new Error('Do not combine all: true with batchId or pinIds');
    }

    if (!options.all && !batchId && !idSet) {
      throw new Error('Provide batchId, pinIds, or set all: true');
    }

    return this.withLock(() => {
      const store = this.readStore();
      const resolvedIds: string[] = [];

      for (const pin of store.pins) {
        if (pin.status !== 'open') continue;
        const matches =
          Boolean(options.all) ||
          ((!batchId || getEffectiveBatchKey(pin) === batchId) && (!idSet || idSet.has(pin.id)));

        if (matches) {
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
      return { resolvedIds, remainingOpen, ...(batchId ? { batchId } : {}) };
    });
  }

  public clearPins(options: { batchId?: string } = {}): {
    clearedPins: number;
    clearedCaptures: number;
    batchId?: string;
  } {
    const hasBatchSelector = options.batchId !== undefined;
    const batchId = normalizeBatchId(options.batchId);
    if (hasBatchSelector && !batchId) {
      throw new Error('batchId must not be empty; omit batchId to clear all pins');
    }

    return this.withLock(() => {
      const store = this.readStore();

      if (batchId) {
        const before = store.pins.length;
        store.pins = store.pins.filter((p) => getEffectiveBatchKey(p) !== batchId);
        const clearedPins = before - store.pins.length;
        delete store.batches[batchId];
        const clearedCaptures = this.pruneUnreferencedAssets(store);
        this.writeStoreAtomic(store);
        return { clearedPins, clearedCaptures, batchId };
      }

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

      // Preserve monotonic nextBatchNumber across full clears so batch IDs never collide
      this.writeStoreAtomic(createEmptyStore(store.nextBatchNumber));
      return { clearedPins, clearedCaptures };
    });
  }

  public getStats(): { openCount: number; resolvedCount: number; totalCount: number; openBatchCount: number; resolvedBatchCount: number } {
    const store = this.readStore();
    let openCount = 0;
    let resolvedCount = 0;
    const batchKeys = new Set<string>();
    const openBatchKeys = new Set<string>();
    for (const pin of store.pins) {
      const key = normalizeBatchId(pin.batchId) ?? `legacy:${extractOrigin(pin.url)}`;
      batchKeys.add(key);
      if (pin.status === 'open') {
        openCount += 1;
        openBatchKeys.add(key);
      } else {
        resolvedCount += 1;
      }
    }
    return {
      openCount,
      resolvedCount,
      totalCount: store.pins.length,
      openBatchCount: openBatchKeys.size,
      resolvedBatchCount: batchKeys.size - openBatchKeys.size,
    };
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
