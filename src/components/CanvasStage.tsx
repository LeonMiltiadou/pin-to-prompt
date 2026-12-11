import React, { useEffect, useRef, useState } from 'react';
import { Check, Trash2, Upload, X } from 'lucide-react';
import {
  AnnotationItem,
  LoadedImage,
  NumberedAnnotation,
  PIN_COLORS,
  PinColorId,
  PinSize,
  QUICK_TAGS,
  RedactStyle,
  ToolMode,
} from '../types/annotations';
import { getPinNumber } from '../core/annotations';
import {
  clientToNormalized,
  isMeaningfulRect,
  normalizedToPixelRect,
  normalizeRect,
  NormalizedPoint,
  NormalizedRect,
} from '../core/geometry';

interface CanvasStageProps {
  image: LoadedImage;
  items: readonly AnnotationItem[];
  numberedItems: NumberedAnnotation[];
  tool: ToolMode;
  colorId: PinColorId;
  pinSize: PinSize;
  boxNumbered: boolean;
  redactStyle: RedactStyle;
  selectedId: string | null;
  hoveredId: string | null;
  popoverId: string | null;
  zoomMode: 'fit' | 'actual';
  onSelect: (id: string | null, openPopover?: boolean) => void;
  onHover: (id: string | null) => void;
  onClosePopover: () => void;
  onAddPin: (x: number, y: number) => void;
  onAddArrow: (x: number, y: number, toX: number, toY: number) => void;
  onAddBox: (rect: NormalizedRect, numbered: boolean) => void;
  onAddRedact: (rect: NormalizedRect, style: RedactStyle) => void;
  onMovePinPreview: (id: string, x: number, y: number) => void;
  onMovePinCommit: (
    id: string,
    x: number,
    y: number,
    beforeItems: readonly AnnotationItem[],
  ) => void;
  onUpdateNote: (id: string, note: string) => void;
  onToggleTag: (id: string, tag: string) => void;
  onDeleteItem: (id: string) => void;
  onDropImageFile: (file: File) => void;
  toolbarSlot: React.ReactNode;
}

interface DraggingPinState {
  id: string;
  startClientX: number;
  startClientY: number;
  moved: boolean;
  beforeItems: readonly AnnotationItem[];
}

interface DrawingSpanState {
  start: NormalizedPoint;
  current: NormalizedPoint;
}

function buildArrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 20,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 6) return null;
  const angle = Math.atan2(dy, dx);
  const hw = headLen * 0.58;
  const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.7);
  const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.7);
  const baseX = x2 - Math.cos(angle) * headLen;
  const baseY = y2 - Math.sin(angle) * headLen;
  const perpX = -Math.sin(angle) * hw;
  const perpY = Math.cos(angle) * hw;
  const headPoints = `${x2},${y2} ${baseX + perpX},${baseY + perpY} ${baseX - perpX},${baseY - perpY}`;
  return { shaftEndX, shaftEndY, headPoints };
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  image,
  items,
  numberedItems,
  tool,
  colorId,
  pinSize,
  boxNumbered,
  redactStyle,
  selectedId,
  hoveredId,
  popoverId,
  zoomMode,
  onSelect,
  onHover,
  onClosePopover,
  onAddPin,
  onAddArrow,
  onAddBox,
  onAddRedact,
  onMovePinPreview,
  onMovePinCommit,
  onUpdateNote,
  onToggleTag,
  onDeleteItem,
  onDropImageFile,
  toolbarSlot,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const popoverInputRef = useRef<HTMLInputElement | null>(null);

  const [imgReadyVersion, setImgReadyVersion] = useState(0);
  const [drawingSpan, setDrawingSpan] = useState<DrawingSpanState | null>(null);
  const [draggingPin, setDraggingPin] = useState<DraggingPinState | null>(null);
  const [isFileDragOver, setIsFileDragOver] = useState(false);

  const colorSpec = PIN_COLORS[colorId];

  // Auto-focus inline popover input whenever popoverId opens
  useEffect(() => {
    if (!popoverId) return;
    const raf = window.requestAnimationFrame(() => {
      const el = popoverInputRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [popoverId]);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      loadedImgRef.current = img;
      setImgReadyVersion((v) => v + 1);
    };
    img.src = image.src;
    return () => {
      active = false;
    };
  }, [image.src]);

  // Draw base image + live irreversible redactions
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img) return;

    const width = img.naturalWidth || image.width;
    const height = img.naturalHeight || image.height;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const redacts = items.filter((it) => it.kind === 'redact');
    if (redacts.length === 0) return;

    const sourceCopy = document.createElement('canvas');
    sourceCopy.width = width;
    sourceCopy.height = height;
    const sctx = sourceCopy.getContext('2d');
    if (sctx) {
      sctx.drawImage(img, 0, 0, width, height);
    }

    const blockSize = Math.max(
      10,
      Math.round(Math.min(width, height) * 0.015),
    );

    for (const r of redacts) {
      const rect = normalizedToPixelRect(r, width, height);
      if (rect.width <= 0 || rect.height <= 0) continue;

      if (r.style === 'pixelate') {
        const smallW = Math.max(2, Math.round(rect.width / blockSize));
        const smallH = Math.max(2, Math.round(rect.height / blockSize));
        const tmp = document.createElement('canvas');
        tmp.width = smallW;
        tmp.height = smallH;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.imageSmoothingEnabled = true;
          tctx.drawImage(
            sourceCopy,
            rect.x,
            rect.y,
            rect.width,
            rect.height,
            0,
            0,
            smallW,
            smallH,
          );
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            tmp,
            0,
            0,
            smallW,
            smallH,
            rect.x,
            rect.y,
            rect.width,
            rect.height,
          );
          ctx.restore();
        }
      } else {
        ctx.save();
        ctx.fillStyle = '#09090B';
        ctx.beginPath();
        ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 4);
        ctx.fill();
        ctx.restore();
      }
    }
  }, [image.width, image.height, imgReadyVersion, items]);

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (!frameRef.current) return;

    const bounds = frameRef.current.getBoundingClientRect();
    const pt = clientToNormalized(e.clientX, e.clientY, bounds);

    if (tool === 'pin') {
      e.preventDefault();
      onAddPin(pt.x, pt.y);
      return;
    }

    e.preventDefault();
    onClosePopover();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawingSpan({ start: pt, current: pt });
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!frameRef.current) return;
    const bounds = frameRef.current.getBoundingClientRect();

    if (draggingPin) {
      const dist = Math.hypot(
        e.clientX - draggingPin.startClientX,
        e.clientY - draggingPin.startClientY,
      );
      if (dist > 3 || draggingPin.moved) {
        const pt = clientToNormalized(e.clientX, e.clientY, bounds);
        if (!draggingPin.moved) {
          setDraggingPin({ ...draggingPin, moved: true });
        }
        onMovePinPreview(draggingPin.id, pt.x, pt.y);
      }
      return;
    }

    if (drawingSpan) {
      const pt = clientToNormalized(e.clientX, e.clientY, bounds);
      setDrawingSpan((prev) => (prev ? { ...prev, current: pt } : null));
    }
  };

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!frameRef.current) return;
    const bounds = frameRef.current.getBoundingClientRect();

    if (draggingPin) {
      if (draggingPin.moved) {
        const pt = clientToNormalized(e.clientX, e.clientY, bounds);
        onMovePinCommit(draggingPin.id, pt.x, pt.y, draggingPin.beforeItems);
      } else {
        onSelect(draggingPin.id, true);
      }
      setDraggingPin(null);
      return;
    }

    if (drawingSpan) {
      const pt = clientToNormalized(e.clientX, e.clientY, bounds);
      const start = drawingSpan.start;
      setDrawingSpan(null);

      if (tool === 'arrow') {
        const dist = Math.hypot(pt.x - start.x, pt.y - start.y);
        if (dist > 0.018) {
          onAddArrow(start.x, start.y, pt.x, pt.y);
        }
        return;
      }

      const rect = normalizeRect(start.x, start.y, pt.x, pt.y);
      if (isMeaningfulRect(rect)) {
        if (tool === 'box') {
          onAddBox(rect, boxNumbered);
        } else if (tool === 'redact') {
          onAddRedact(rect, redactStyle);
        }
      }
    }
  };

  const handleMarkerPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    markerId: string,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelect(markerId, false);
    setDraggingPin({
      id: markerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
      beforeItems: items,
    });
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isFileDragOver) setIsFileDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsFileDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsFileDragOver(false);
    const file = Array.from(e.dataTransfer.files).find((f) =>
      f.type.startsWith('image/'),
    );
    if (file) {
      onDropImageFile(file);
    }
  };

  const previewRect =
    drawingSpan && (tool === 'box' || tool === 'redact')
      ? normalizeRect(
          drawingSpan.start.x,
          drawingSpan.start.y,
          drawingSpan.current.x,
          drawingSpan.current.y,
        )
      : null;

  const previewArrow =
    drawingSpan && tool === 'arrow'
      ? buildArrowGeometry(
          drawingSpan.start.x * image.width,
          drawingSpan.start.y * image.height,
          drawingSpan.current.x * image.width,
          drawingSpan.current.y * image.height,
          pinSize === 'l' ? 28 : 22,
        )
      : null;

  const pinSizePx = pinSize === 'l' ? 36 : 28;
  const cursorClass =
    tool === 'redact' ? 'cursor-redact' : 'cursor-crosshair';

  const activePopoverItem = popoverId
    ? numberedItems.find((it) => it.id === popoverId) ?? null
    : null;

  // Compute safe popover anchor position in normalized 0..1 space
  let popoverStyle: React.CSSProperties | undefined;
  if (activePopoverItem) {
    const anchorX =
      activePopoverItem.kind === 'box'
        ? activePopoverItem.x
        : activePopoverItem.x;
    const anchorY =
      activePopoverItem.kind === 'box'
        ? activePopoverItem.y
        : activePopoverItem.y;
    const placeLeft = anchorX > 0.56;
    const placeAbove = anchorY > 0.64;

    popoverStyle = {
      left: `${Math.min(0.94, Math.max(0.06, anchorX)) * 100}%`,
      top: `${Math.min(0.92, Math.max(0.08, anchorY)) * 100}%`,
      transform: `translate(${placeLeft ? 'calc(-100% - 18px)' : '20px'}, ${
        placeAbove ? 'calc(-100% - 10px)' : '-14px'
      })`,
    };
  }

  return (
    <div
      ref={stageRef}
      className={`canvas-stage ${zoomMode === 'actual' ? 'zoom-actual' : 'zoom-fit'}`}
      style={{ '--accent-glow': colorSpec.glow } as React.CSSProperties}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Subtle top-left resolution pill */}
      <div className="stage-corner-meta" aria-hidden="true">
        <span className="corner-pill">
          {image.width} × {image.height}
        </span>
        <span className="corner-pill hint">
          {tool === 'pin' && 'Click to drop pin · Drag to move'}
          {tool === 'arrow' && 'Drag from badge toward the bug'}
          {tool === 'box' && 'Drag to frame a region'}
          {tool === 'redact' &&
            `Drag to ${redactStyle === 'pixelate' ? 'pixelate' : 'black out'} secrets`}
        </span>
      </div>

      <div className="canvas-scroll-inner">
        <div
          ref={frameRef}
          className={`screenshot-frame ${cursorClass}`}
          data-testid="screenshot-frame"
          style={
            zoomMode === 'actual'
              ? { width: `${image.width}px`, maxWidth: 'none' }
              : undefined
          }
          onPointerDown={handleSurfacePointerDown}
          onPointerMove={handleSurfacePointerMove}
          onPointerUp={handleSurfacePointerUp}
        >
          <canvas
            ref={canvasRef}
            className="screenshot-canvas"
            width={image.width}
            height={image.height}
          />

          {/* Vector SVG Layer for Arrows */}
          <svg
            className="arrow-svg-layer"
            viewBox={`0 0 ${image.width} ${image.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {items
              .filter((it) => it.kind === 'arrow')
              .map((arrow) => {
                const x1 = arrow.x * image.width;
                const y1 = arrow.y * image.height;
                const x2 = arrow.toX * image.width;
                const y2 = arrow.toY * image.height;
                const geom = buildArrowGeometry(
                  x1,
                  y1,
                  x2,
                  y2,
                  pinSize === 'l' ? 30 : 23,
                );
                if (!geom) return null;
                const strokeW = pinSize === 'l' ? 7 : 5.2;
                const isEmphasized =
                  selectedId === arrow.id || hoveredId === arrow.id;
                return (
                  <g
                    key={arrow.id}
                    className={`arrow-group ${isEmphasized ? 'emphasized' : ''}`}
                  >
                    {/* Dark halo */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={geom.shaftEndX}
                      y2={geom.shaftEndY}
                      stroke="#09090B"
                      strokeWidth={strokeW + 5}
                      strokeLinecap="round"
                    />
                    <polygon
                      points={geom.headPoints}
                      fill="#09090B"
                      stroke="#09090B"
                      strokeWidth={4.5}
                      strokeLinejoin="round"
                    />
                    {/* White crisp separator */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={geom.shaftEndX}
                      y2={geom.shaftEndY}
                      stroke="#FFFFFF"
                      strokeWidth={strokeW + 2.2}
                      strokeLinecap="round"
                    />
                    <polygon
                      points={geom.headPoints}
                      fill="#FFFFFF"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                    {/* Vivid accent arrow */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={geom.shaftEndX}
                      y2={geom.shaftEndY}
                      stroke={colorSpec.fill}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                    />
                    <polygon points={geom.headPoints} fill={colorSpec.fill} />
                  </g>
                );
              })}

            {/* Live rubber-band arrow preview */}
            {previewArrow && drawingSpan && (
              <g className="arrow-group preview">
                <line
                  x1={drawingSpan.start.x * image.width}
                  y1={drawingSpan.start.y * image.height}
                  x2={previewArrow.shaftEndX}
                  y2={previewArrow.shaftEndY}
                  stroke="#09090B"
                  strokeWidth={9}
                  strokeLinecap="round"
                  opacity={0.75}
                />
                <line
                  x1={drawingSpan.start.x * image.width}
                  y1={drawingSpan.start.y * image.height}
                  x2={previewArrow.shaftEndX}
                  y2={previewArrow.shaftEndY}
                  stroke={colorSpec.fill}
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray="10 6"
                />
                <polygon
                  points={previewArrow.headPoints}
                  fill={colorSpec.fill}
                  stroke="#09090B"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              </g>
            )}
          </svg>

          {/* Interactive overlay layer */}
          <div className="annotation-layer">
            {/* Redact interactive hover frames */}
            {items
              .filter((it) => it.kind === 'redact')
              .map((redact) => (
                <div
                  key={redact.id}
                  className="redact-overlay"
                  style={{
                    left: `${redact.x * 100}%`,
                    top: `${redact.y * 100}%`,
                    width: `${redact.width * 100}%`,
                    height: `${redact.height * 100}%`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="overlay-delete-chip"
                    title="Remove redaction"
                    aria-label="Remove redaction"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteItem(redact.id);
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}

            {/* Highlight boxes */}
            {items
              .filter((it) => it.kind === 'box')
              .map((box) => {
                const pinNum = getPinNumber(items, box.id);
                const isSelected = selectedId === box.id;
                const isHovered = hoveredId === box.id;
                return (
                  <div
                    key={box.id}
                    className={`box-annotation ${isSelected ? 'selected' : ''} ${
                      isHovered ? 'hovered' : ''
                    }`}
                    data-testid={pinNum ? `box-marker-${pinNum}` : undefined}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.width * 100}%`,
                      height: `${box.height * 100}%`,
                      borderColor: colorSpec.fill,
                      backgroundColor: colorSpec.boxFill,
                    }}
                    onMouseEnter={() => onHover(box.id)}
                    onMouseLeave={() => onHover(null)}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (box.numbered) {
                        onSelect(box.id, true);
                      }
                    }}
                  >
                    {pinNum !== null ? (
                      <span
                        className={`box-pin-badge ${isHovered ? 'pulsing' : ''}`}
                        style={{
                          width: `${Math.round(pinSizePx * 0.9)}px`,
                          height: `${Math.round(pinSizePx * 0.9)}px`,
                          fontSize: `${Math.round(pinSizePx * 0.46)}px`,
                          backgroundColor: colorSpec.fill,
                          color: colorSpec.text,
                          '--pin-ring': colorSpec.ring,
                        } as React.CSSProperties}
                      >
                        {pinNum}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="overlay-delete-chip"
                        title="Remove highlight box"
                        aria-label="Remove highlight box"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteItem(box.id);
                        }}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                );
              })}

            {/* Numbered pins & arrow tail badges */}
            {items
              .filter((it) => it.kind === 'pin' || it.kind === 'arrow')
              .map((marker) => {
                const pinNum = getPinNumber(items, marker.id);
                if (pinNum === null) return null;
                const isSelected = selectedId === marker.id;
                const isHovered = hoveredId === marker.id;
                const isDragging =
                  draggingPin?.id === marker.id && draggingPin.moved;
                return (
                  <button
                    key={marker.id}
                    type="button"
                    className={`pin-marker ${isSelected ? 'selected' : ''} ${
                      isHovered ? 'hovered' : ''
                    } ${isDragging ? 'dragging' : ''}`}
                    data-testid={`pin-marker-${pinNum}`}
                    style={{
                      left: `${marker.x * 100}%`,
                      top: `${marker.y * 100}%`,
                      width: `${pinSizePx}px`,
                      height: `${pinSizePx}px`,
                      fontSize:
                        pinNum >= 10
                          ? `${Math.round(pinSizePx * 0.44)}px`
                          : `${Math.round(pinSizePx * 0.52)}px`,
                      backgroundColor: colorSpec.fill,
                      color: colorSpec.text,
                      '--pin-ring': colorSpec.ring,
                    } as React.CSSProperties}
                    title={`Pin ${pinNum} · Click to edit note, drag to move`}
                    aria-label={`Pin ${pinNum}`}
                    onMouseEnter={() => onHover(marker.id)}
                    onMouseLeave={() => onHover(null)}
                    onPointerDown={(e) => handleMarkerPointerDown(e, marker.id)}
                    onPointerMove={handleSurfacePointerMove}
                    onPointerUp={handleSurfacePointerUp}
                  >
                    {pinNum}
                  </button>
                );
              })}

            {/* Live rubber-band preview for Box / Redact */}
            {previewRect && (
              <div
                className={`drag-preview-rect ${
                  tool === 'redact' ? 'is-redact' : 'is-box'
                }`}
                style={{
                  left: `${previewRect.x * 100}%`,
                  top: `${previewRect.y * 100}%`,
                  width: `${previewRect.width * 100}%`,
                  height: `${previewRect.height * 100}%`,
                  borderColor: tool === 'redact' ? '#FFFFFF' : colorSpec.fill,
                  backgroundColor:
                    tool === 'redact'
                      ? 'rgba(9, 9, 11, 0.58)'
                      : colorSpec.boxFill,
                }}
              />
            )}

            {/* Floating Frosted-Glass Quick-Note Popover directly on Canvas */}
            {activePopoverItem && popoverStyle && (
              <div
                className="canvas-popover"
                data-testid="canvas-popover"
                style={popoverStyle}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="popover-head">
                  <div className="popover-id">
                    <span
                      className="pin-badge-xs"
                      style={{
                        backgroundColor: colorSpec.fill,
                        color: colorSpec.text,
                      }}
                    >
                      {activePopoverItem.number}
                    </span>
                    <span className="popover-title">
                      {activePopoverItem.kind === 'arrow'
                        ? `Arrow ${activePopoverItem.number}`
                        : activePopoverItem.kind === 'box'
                        ? `Region ${activePopoverItem.number}`
                        : `Pin ${activePopoverItem.number}`}
                    </span>
                  </div>
                  <div className="popover-head-actions">
                    <button
                      type="button"
                      className="popover-icon-btn danger"
                      title="Delete marker"
                      aria-label="Delete marker"
                      onClick={() => {
                        onDeleteItem(activePopoverItem.id);
                        onClosePopover();
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                    <button
                      type="button"
                      className="popover-icon-btn"
                      title="Close (Esc)"
                      aria-label="Close quick note"
                      onClick={onClosePopover}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>

                <input
                  ref={popoverInputRef}
                  type="text"
                  className="popover-input"
                  data-testid="popover-note-input"
                  placeholder="What should change here? (Enter to save)"
                  value={activePopoverItem.note}
                  onChange={(e) =>
                    onUpdateNote(activePopoverItem.id, e.target.value)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onClosePopover();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      onClosePopover();
                    }
                  }}
                />

                <div className="popover-footer">
                  <div className="popover-tags">
                    {QUICK_TAGS.slice(0, 4).map((tag) => {
                      const active = activePopoverItem.tags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`popover-tag ${active ? 'active' : ''}`}
                          onClick={() => {
                            onToggleTag(activePopoverItem.id, tag);
                            popoverInputRef.current?.focus();
                          }}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="popover-done-btn"
                    data-testid="popover-done"
                    onClick={onClosePopover}
                  >
                    <Check size={12} />
                    <span>Done</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Frosted-Glass Bottom Tool Dock */}
      {toolbarSlot}

      {/* Drag-and-drop image overlay */}
      {isFileDragOver && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">
            <Upload size={28} />
            <strong>Drop screenshot to annotate</strong>
            <span>PNG, JPG, or WebP · Stays 100% in your browser</span>
          </div>
        </div>
      )}
    </div>
  );
};
