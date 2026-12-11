import React from 'react';
import {
  MapPin,
  ArrowUpRight,
  Square,
  EyeOff,
  Undo2,
  Redo2,
  Maximize2,
  ZoomIn,
  Hash,
  Grid2x2,
  Square as SolidSquare,
} from 'lucide-react';
import {
  PIN_COLOR_LIST,
  PinColorId,
  PinSize,
  RedactStyle,
  ToolMode,
} from '../types/annotations';

interface ToolbarProps {
  tool: ToolMode;
  onToolChange: (tool: ToolMode) => void;
  colorId: PinColorId;
  onColorChange: (color: PinColorId) => void;
  pinSize: PinSize;
  onPinSizeChange: (size: PinSize) => void;
  boxNumbered: boolean;
  onBoxNumberedChange: (numbered: boolean) => void;
  redactStyle: RedactStyle;
  onRedactStyleChange: (style: RedactStyle) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoomMode: 'fit' | 'actual';
  onToggleZoom: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  tool,
  onToolChange,
  colorId,
  onColorChange,
  pinSize,
  onPinSizeChange,
  boxNumbered,
  onBoxNumberedChange,
  redactStyle,
  onRedactStyleChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoomMode,
  onToggleZoom,
}) => {
  return (
    <div className="floating-dock-anchor">
      <div className="floating-dock" role="toolbar" aria-label="Annotation tools">
        {/* Tool Modes */}
        <div className="dock-group segmented" role="radiogroup" aria-label="Tool mode">
          <button
            type="button"
            className={`dock-seg-btn ${tool === 'pin' ? 'active' : ''}`}
            onClick={() => onToolChange('pin')}
            title="Numbered Pin (P)"
            data-testid="tool-pin"
          >
            <MapPin size={14} />
            <span>Pin</span>
            <kbd className="kbd">P</kbd>
          </button>
          <button
            type="button"
            className={`dock-seg-btn ${tool === 'arrow' ? 'active' : ''}`}
            onClick={() => onToolChange('arrow')}
            title="Numbered Arrow - point without covering text (A)"
            data-testid="tool-arrow"
          >
            <ArrowUpRight size={14} />
            <span>Arrow</span>
            <kbd className="kbd">A</kbd>
          </button>
          <button
            type="button"
            className={`dock-seg-btn ${tool === 'box' ? 'active' : ''}`}
            onClick={() => onToolChange('box')}
            title="Highlight Box (R)"
            data-testid="tool-box"
          >
            <Square size={14} />
            <span>Box</span>
            <kbd className="kbd">R</kbd>
          </button>
          <button
            type="button"
            className={`dock-seg-btn ${tool === 'redact' ? 'active' : ''}`}
            onClick={() => onToolChange('redact')}
            title="Irreversible Redact / Blur (B)"
            data-testid="tool-redact"
          >
            <EyeOff size={14} />
            <span>Redact</span>
            <kbd className="kbd">B</kbd>
          </button>
        </div>

        {/* Contextual sub-control */}
        {tool === 'box' && (
          <>
            <div className="dock-divider" aria-hidden="true" />
            <button
              type="button"
              className={`dock-pill-toggle ${boxNumbered ? 'active' : ''}`}
              onClick={() => onBoxNumberedChange(!boxNumbered)}
              title="Link highlight box as a numbered item in the prompt"
            >
              <Hash size={12} />
              <span>{boxNumbered ? 'Numbered' : 'Outline'}</span>
            </button>
          </>
        )}

        {tool === 'redact' && (
          <>
            <div className="dock-divider" aria-hidden="true" />
            <div className="dock-group segmented compact" role="radiogroup" aria-label="Redaction style">
              <button
                type="button"
                className={`dock-seg-btn ${redactStyle === 'pixelate' ? 'active' : ''}`}
                onClick={() => onRedactStyleChange('pixelate')}
                title="Irreversible pixelation"
                data-testid="redact-pixelate"
              >
                <Grid2x2 size={13} />
                <span>Pixelate</span>
              </button>
              <button
                type="button"
                className={`dock-seg-btn ${redactStyle === 'solid' ? 'active' : ''}`}
                onClick={() => onRedactStyleChange('solid')}
                title="Solid black bar"
                data-testid="redact-solid"
              >
                <SolidSquare size={11} fill="currentColor" />
                <span>Solid</span>
              </button>
            </div>
          </>
        )}

        <div className="dock-divider" aria-hidden="true" />

        {/* Color Swatches */}
        <div className="dock-group swatch-group" role="radiogroup" aria-label="Marker color">
          {PIN_COLOR_LIST.map((spec) => (
            <button
              key={spec.id}
              type="button"
              className={`swatch-btn ${colorId === spec.id ? 'active' : ''}`}
              onClick={() => onColorChange(spec.id)}
              title={spec.label}
              aria-label={spec.label}
              aria-checked={colorId === spec.id}
              role="radio"
              data-testid={`color-${spec.id}`}
              style={{ '--swatch-color': spec.fill } as React.CSSProperties}
            >
              <span className="swatch-dot" />
            </button>
          ))}
        </div>

        {/* Size */}
        <div className="dock-group segmented compact" role="radiogroup" aria-label="Marker size">
          <button
            type="button"
            className={`dock-seg-btn ${pinSize === 'm' ? 'active' : ''}`}
            onClick={() => onPinSizeChange('m')}
            title="Medium pins"
          >
            M
          </button>
          <button
            type="button"
            className={`dock-seg-btn ${pinSize === 'l' ? 'active' : ''}`}
            onClick={() => onPinSizeChange('l')}
            title="Large pins (Retina / 4K)"
          >
            L
          </button>
        </div>

        <div className="dock-divider hide-mobile" aria-hidden="true" />

        {/* Undo / Redo / Zoom */}
        <div className="dock-group">
          <button
            type="button"
            className="dock-icon-btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Cmd+Z)"
            aria-label="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="dock-icon-btn"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Cmd+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            className={`dock-icon-btn with-label ${zoomMode === 'actual' ? 'active' : ''}`}
            onClick={onToggleZoom}
            title={zoomMode === 'fit' ? 'Inspect at 100%' : 'Fit to canvas'}
          >
            {zoomMode === 'fit' ? <ZoomIn size={13} /> : <Maximize2 size={13} />}
            <span>{zoomMode === 'fit' ? 'Fit' : '100%'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
