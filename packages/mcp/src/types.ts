export type PinStatus = 'open' | 'resolved';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DebugSource {
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
}

export interface ElementContext {
  selector: string;
  tag: string;
  id?: string;
  classes: string[];
  text: string;
  outerHtml: string;
  boundingBox: BoundingBox;
  componentName?: string;
  debugSource?: DebugSource;
  computedStyles: Record<string, string>;
}

export interface ViewportInfo {
  width: number;
  height: number;
  dpr: number;
}

export interface ConsoleErrorEntry {
  type: 'error' | 'unhandledrejection';
  message: string;
  timestamp: string;
}

export interface PinRecord {
  id: string;
  batchId?: string;
  number: number;
  note: string;
  status: PinStatus;
  resolution?: string;
  resolvedAt?: string;
  createdAt: string;
  url: string;
  title: string;
  viewport: ViewportInfo;
  element: ElementContext;
  consoleErrors: ConsoleErrorEntry[];
  captureId?: string;
}

export interface BatchRecord {
  id: string;
  number: number;
  origin: string;
  url: string;
  title: string;
  createdAt: string;
  captureId?: string;
  targetId?: string;
  targetName?: string;
}

export interface BatchSummary {
  id: string;
  number: number;
  origin: string;
  url: string;
  title: string;
  createdAt: string;
  openCount: number;
  resolvedCount: number;
  totalCount: number;
  previewNote: string;
  targetId?: string;
  targetName?: string;
}

export interface CaptureRecord {
  id: string;
  url: string;
  title: string;
  createdAt: string;
  fileName: string;
  mimeType: 'image/png';
}

export interface PinStoreData {
  version: 1;
  nextBatchNumber: number;
  batches: Record<string, BatchRecord>;
  pins: PinRecord[];
  captures: Record<string, CaptureRecord>;
}

export interface IncomingPinInput {
  id?: string;
  number: number;
  note: string;
  element: ElementContext;
}

export interface PinSubmissionInput {
  url: string;
  title: string;
  viewport: ViewportInfo;
  pins: IncomingPinInput[];
  consoleErrors?: ConsoleErrorEntry[];
  screenshotDataUrl?: string;
  targetId?: string;
  targetName?: string;
}

export interface DispatchTarget {
  id: string;
  name: string;
  subtitle?: string;
  status?: string;
}

export interface TargetsResponse {
  enabled: boolean;
  targets: DispatchTarget[];
  error?: string;
}

export interface DispatchWebhookPayload {
  batchId: string;
  targetId: string;
  targetName?: string;
  url: string;
  origin: string;
  title: string;
  pinCount: number;
  pins: Array<{
    number: number;
    note: string;
    selector: string;
    componentName?: string;
  }>;
}

export interface BridgeConfig {
  token: string;
  createdAt: string;
}

export interface RuntimePaths {
  baseDir: string;
  configPath: string;
  storePath: string;
  capturesDir: string;
  lockPath: string;
}
