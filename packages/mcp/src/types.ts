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
