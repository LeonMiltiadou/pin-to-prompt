export type ToolMode = 'pin' | 'arrow' | 'box' | 'redact';

export type PinColorId = 'orange' | 'emerald' | 'crimson' | 'cyan';

export interface PinColorSpec {
  id: PinColorId;
  label: string;
  fill: string;
  text: string;
  boxFill: string;
  ring: string;
  glow: string;
}

export const PIN_COLORS: Record<PinColorId, PinColorSpec> = {
  orange: {
    id: 'orange',
    label: 'Safety Orange',
    fill: '#FF5C00',
    text: '#FFFFFF',
    boxFill: 'rgba(255, 92, 0, 0.13)',
    ring: '#FF8A47',
    glow: 'rgba(255, 92, 0, 0.42)',
  },
  emerald: {
    id: 'emerald',
    label: 'Electric Emerald',
    fill: '#00C982',
    text: '#041F15',
    boxFill: 'rgba(0, 201, 130, 0.13)',
    ring: '#4BE8AE',
    glow: 'rgba(0, 201, 130, 0.4)',
  },
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    fill: '#F42A57',
    text: '#FFFFFF',
    boxFill: 'rgba(244, 42, 87, 0.13)',
    ring: '#FF6B8B',
    glow: 'rgba(244, 42, 87, 0.4)',
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    fill: '#00C2FF',
    text: '#041A24',
    boxFill: 'rgba(0, 194, 255, 0.13)',
    ring: '#6BDDFF',
    glow: 'rgba(0, 194, 255, 0.4)',
  },
};

export const PIN_COLOR_LIST: PinColorSpec[] = [
  PIN_COLORS.orange,
  PIN_COLORS.emerald,
  PIN_COLORS.crimson,
  PIN_COLORS.cyan,
];

export type PinSize = 'm' | 'l';

export type RedactStyle = 'pixelate' | 'solid';

export type PromptFormat = 'claude-code' | 'chat' | 'github-issue';

export const QUICK_TAGS = [
  'Fix alignment',
  'Change copy',
  'Spacing',
  'Bug',
  'Remove',
] as const;

export type QuickTag = (typeof QUICK_TAGS)[number];

export interface PinAnnotation {
  id: string;
  kind: 'pin';
  /** Normalized 0..1 horizontal position relative to image width */
  x: number;
  /** Normalized 0..1 vertical position relative to image height */
  y: number;
  note: string;
  tags: string[];
}

export interface ArrowAnnotation {
  id: string;
  kind: 'arrow';
  /** Normalized 0..1 tail (badge) position */
  x: number;
  y: number;
  /** Normalized 0..1 tip (arrowhead) position */
  toX: number;
  toY: number;
  note: string;
  tags: string[];
}

export interface BoxAnnotation {
  id: string;
  kind: 'box';
  /** Normalized 0..1 top-left X */
  x: number;
  /** Normalized 0..1 top-left Y */
  y: number;
  /** Normalized 0..1 width */
  width: number;
  /** Normalized 0..1 height */
  height: number;
  /** Whether this region receives a sequential pin number & appears in the prompt list */
  numbered: boolean;
  note: string;
  tags: string[];
}

export interface RedactAnnotation {
  id: string;
  kind: 'redact';
  /** Normalized 0..1 top-left X */
  x: number;
  /** Normalized 0..1 top-left Y */
  y: number;
  /** Normalized 0..1 width */
  width: number;
  /** Normalized 0..1 height */
  height: number;
  style: RedactStyle;
}

export type AnnotationItem =
  | PinAnnotation
  | ArrowAnnotation
  | BoxAnnotation
  | RedactAnnotation;

export type NumberedAnnotation = (
  | PinAnnotation
  | ArrowAnnotation
  | BoxAnnotation
) & {
  number: number;
};

export interface LoadedImage {
  src: string;
  width: number;
  height: number;
  name: string;
  isSample: boolean;
}
