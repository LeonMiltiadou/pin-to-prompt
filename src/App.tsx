import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Eraser,
  Moon,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import {
  AnnotationItem,
  LoadedImage,
  PinColorId,
  PinSize,
  PromptFormat,
  RedactStyle,
  ToolMode,
} from './types/annotations';
import {
  addAnnotation,
  createAnnotationId,
  deleteAnnotation,
  getNumberedAnnotations,
  moveAnnotation,
  reorderNumberedAnnotation,
  toggleAnnotationTag,
  updateAnnotationNote,
} from './core/annotations';
import {
  canRedo,
  canUndo,
  createHistory,
  HistoryState,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
} from './core/history';
import { buildPrompt } from './core/promptBuilder';
import { NormalizedRect } from './core/geometry';
import {
  createSampleAnnotations,
  generateSampleScreenshot,
} from './core/sampleScene';
import {
  canvasToPngBlob,
  copyPngBlobToClipboard,
  renderAnnotatedCanvas,
  triggerBlobDownload,
} from './core/exportCanvas';
import { Toolbar } from './components/Toolbar';
import { CanvasStage } from './components/CanvasStage';
import { PromptPanel } from './components/PromptPanel';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warn';
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [image, setImage] = useState<LoadedImage>(() =>
    generateSampleScreenshot(),
  );
  const [history, setHistory] = useState<HistoryState<AnnotationItem[]>>(() =>
    createHistory(createSampleAnnotations()),
  );
  const [tool, setTool] = useState<ToolMode>('pin');
  const [colorId, setColorId] = useState<PinColorId>('orange');
  const [pinSize, setPinSize] = useState<PinSize>('m');
  const [boxNumbered, setBoxNumbered] = useState<boolean>(true);
  const [redactStyle, setRedactStyle] = useState<RedactStyle>('pixelate');
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual'>('fit');

  const [selectedId, setSelectedId] = useState<string | null>('sample-arrow-1');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [popoverId, setPopoverId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState<number>(0);
  const [context, setContext] = useState<string>('');
  const [format, setFormat] = useState<PromptFormat>('claude-code');

  const [copyPngState, setCopyPngState] = useState<'idle' | 'working' | 'done'>(
    'idle',
  );
  const [copyPromptState, setCopyPromptState] = useState<'idle' | 'done'>(
    'idle',
  );
  const [pngCopiedStep, setPngCopiedStep] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const items = history.present;
  const numberedItems = useMemo(() => getNumberedAnnotations(items), [items]);
  const generatedPrompt = useMemo(
    () => buildPrompt({ items, format, context }),
    [items, format, context],
  );

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3200);
    },
    [],
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const loadImageFromBlob = useCallback(
    (blob: Blob, name: string) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          setImage({
            src: dataUrl,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            name,
            isSample: false,
          });
          setHistory(createHistory([]));
          setSelectedId(null);
          setPopoverId(null);
          setPngCopiedStep(false);
          setZoomMode('fit');
          showToast(
            `Loaded ${name} (${img.naturalWidth}×${img.naturalHeight}) · Click to drop Pin 1`,
            'success',
          );
        };
        img.onerror = () => {
          showToast('Could not read that image file.', 'warn');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(blob);
    },
    [showToast],
  );

  const handleLoadSample = useCallback(() => {
    setImage(generateSampleScreenshot());
    setHistory(createHistory(createSampleAnnotations()));
    setSelectedId('sample-arrow-1');
    setPopoverId(null);
    setPngCopiedStep(false);
    setZoomMode('fit');
    showToast('Loaded sample dashboard with 3 demo annotations', 'info');
  }, [showToast]);

  const handlePasteButton = useCallback(async () => {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.read === 'function'
    ) {
      try {
        const clipboardItems = await navigator.clipboard.read();
        for (const cItem of clipboardItems) {
          const imgType = cItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await cItem.getType(imgType);
            loadImageFromBlob(blob, 'pasted-screenshot.png');
            return;
          }
        }
        showToast(
          'No image on clipboard · Copy a screenshot first, then press Cmd+V / Ctrl+V.',
          'warn',
        );
        return;
      } catch {
        // Fall through to shortcut hint
      }
    }
    showToast('Press Cmd+V / Ctrl+V anywhere to paste a screenshot.', 'info');
  }, [loadImageFromBlob, showToast]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      const itemsList = Array.from(clipboardData.items);
      const imageItem = itemsList.find((it) => it.type.startsWith('image/'));
      if (!imageItem) return;

      const file = imageItem.getAsFile();
      if (file) {
        e.preventDefault();
        loadImageFromBlob(file, file.name || 'pasted-screenshot.png');
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadImageFromBlob]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
    setPopoverId(null);
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
    setPopoverId(null);
  }, []);

  const handleDeleteItem = useCallback((id: string) => {
    setHistory((prev) => pushHistory(prev, deleteAnnotation(prev.present, id)));
    setSelectedId((curr) => (curr === id ? null : curr));
    setPopoverId((curr) => (curr === id ? null : curr));
  }, []);

  // Global keyboard shortcuts (P / A / R / B / Cmd+Z / Esc / Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      const editing = isEditableElement(e.target);

      if (meta && e.key.toLowerCase() === 'z' && !editing) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if (meta && e.key.toLowerCase() === 'y' && !editing) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (editing) return;

      const key = e.key.toLowerCase();
      if (key === 'p' && !meta && !e.altKey) {
        e.preventDefault();
        setTool('pin');
      } else if (key === 'a' && !meta && !e.altKey) {
        e.preventDefault();
        setTool('arrow');
      } else if (key === 'r' && !meta && !e.altKey) {
        e.preventDefault();
        setTool('box');
      } else if (key === 'b' && !meta && !e.altKey) {
        e.preventDefault();
        setTool('redact');
      } else if (key === 'escape') {
        setPopoverId(null);
        setSelectedId(null);
      } else if (
        (key === 'delete' || key === 'backspace') &&
        selectedId
      ) {
        e.preventDefault();
        handleDeleteItem(selectedId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteItem, handleRedo, handleUndo, selectedId]);

  const handleCanvasSelect = useCallback(
    (id: string | null, openPopover = false) => {
      setSelectedId(id);
      setPopoverId(openPopover ? id : null);
      if (id) {
        setFocusTick((t) => t + 1);
      }
    },
    [],
  );

  const handlePanelSelect = useCallback((id: string) => {
    setSelectedId(id);
    setPopoverId(null);
  }, []);

  const handleAddPin = useCallback((x: number, y: number) => {
    const newPin: AnnotationItem = {
      id: createAnnotationId('pin'),
      kind: 'pin',
      x,
      y,
      note: '',
      tags: [],
    };
    setHistory((prev) => pushHistory(prev, addAnnotation(prev.present, newPin)));
    setSelectedId(newPin.id);
    setPopoverId(newPin.id);
    setPngCopiedStep(false);
    setFocusTick((t) => t + 1);
  }, []);

  const handleAddArrow = useCallback(
    (x: number, y: number, toX: number, toY: number) => {
      const newArrow: AnnotationItem = {
        id: createAnnotationId('arrow'),
        kind: 'arrow',
        x,
        y,
        toX,
        toY,
        note: '',
        tags: [],
      };
      setHistory((prev) =>
        pushHistory(prev, addAnnotation(prev.present, newArrow)),
      );
      setSelectedId(newArrow.id);
      setPopoverId(newArrow.id);
      setPngCopiedStep(false);
      setFocusTick((t) => t + 1);
    },
    [],
  );

  const handleAddBox = useCallback((rect: NormalizedRect, numbered: boolean) => {
    const newBox: AnnotationItem = {
      id: createAnnotationId('box'),
      kind: 'box',
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      numbered,
      note: '',
      tags: [],
    };
    setHistory((prev) => pushHistory(prev, addAnnotation(prev.present, newBox)));
    setPngCopiedStep(false);
    if (numbered) {
      setSelectedId(newBox.id);
      setPopoverId(newBox.id);
      setFocusTick((t) => t + 1);
    }
  }, []);

  const handleAddRedact = useCallback(
    (rect: NormalizedRect, style: RedactStyle) => {
      const newRedact: AnnotationItem = {
        id: createAnnotationId('redact'),
        kind: 'redact',
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        style,
      };
      setHistory((prev) =>
        pushHistory(prev, addAnnotation(prev.present, newRedact)),
      );
      setPngCopiedStep(false);
      showToast(
        style === 'pixelate'
          ? 'Irreversible pixelation baked into exported PNG'
          : 'Solid black redaction baked into exported PNG',
        'info',
      );
    },
    [showToast],
  );

  const handleMovePinPreview = useCallback(
    (id: string, x: number, y: number) => {
      setHistory((prev) =>
        replacePresent(prev, moveAnnotation(prev.present, id, x, y)),
      );
    },
    [],
  );

  const handleMovePinCommit = useCallback(
    (
      id: string,
      x: number,
      y: number,
      beforeItems: readonly AnnotationItem[],
    ) => {
      setHistory((prev) => {
        const moved = moveAnnotation(beforeItems, id, x, y);
        return {
          past: [...prev.past, [...beforeItems]].slice(-50),
          present: moved,
          future: [],
        };
      });
    },
    [],
  );

  const handleUpdateNote = useCallback((id: string, note: string) => {
    setHistory((prev) =>
      replacePresent(prev, updateAnnotationNote(prev.present, id, note)),
    );
  }, []);

  const handleToggleTag = useCallback((id: string, tag: string) => {
    setHistory((prev) =>
      pushHistory(prev, toggleAnnotationTag(prev.present, id, tag)),
    );
  }, []);

  const handleReorder = useCallback((fromIdx: number, toIdx: number) => {
    setHistory((prev) =>
      pushHistory(prev, reorderNumberedAnnotation(prev.present, fromIdx, toIdx)),
    );
  }, []);

  const handleClearAll = useCallback(() => {
    if (items.length === 0) return;
    setHistory((prev) => pushHistory(prev, []));
    setSelectedId(null);
    setPopoverId(null);
    setPngCopiedStep(false);
    showToast('Cleared annotations (Cmd+Z to undo)', 'info');
  }, [items.length, showToast]);

  const handleCopyPng = useCallback(async () => {
    setCopyPngState('working');
    try {
      const canvas = await renderAnnotatedCanvas(image.src, items, {
        colorId,
        pinSize,
      });
      const blob = await canvasToPngBlob(canvas);
      const res = await copyPngBlobToClipboard(blob);
      if (res.copied) {
        setCopyPngState('done');
        setPngCopiedStep(true);
        showToast(
          'Step 1 done: Annotated PNG copied. Next, paste it and click Copy Prompt.',
          'success',
        );
        window.setTimeout(() => setCopyPngState('idle'), 2400);
      } else {
        triggerBlobDownload(blob, 'pin-to-prompt.png');
        setCopyPngState('done');
        setPngCopiedStep(true);
        showToast(
          'Downloaded pin-to-prompt.png · Next, click Copy Prompt.',
          'info',
        );
        window.setTimeout(() => setCopyPngState('idle'), 2400);
      }
    } catch {
      setCopyPngState('idle');
      showToast('Failed to render annotated PNG.', 'warn');
    }
  }, [colorId, image.src, items, pinSize, showToast]);

  const handleDownloadPng = useCallback(async () => {
    try {
      const canvas = await renderAnnotatedCanvas(image.src, items, {
        colorId,
        pinSize,
      });
      const blob = await canvasToPngBlob(canvas);
      triggerBlobDownload(blob, 'pin-to-prompt.png');
      showToast('Downloaded pin-to-prompt.png', 'success');
    } catch {
      showToast('Failed to export PNG.', 'warn');
    }
  }, [colorId, image.src, items, pinSize, showToast]);

  const handleCopyPrompt = useCallback(async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(generatedPrompt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = generatedPrompt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopyPromptState('done');
      setPngCopiedStep(false);
      showToast('Structured prompt copied to clipboard.', 'success');
      window.setTimeout(() => setCopyPromptState('idle'), 2000);
    } catch {
      showToast('Could not copy prompt · Select and copy manually.', 'warn');
    }
  }, [generatedPrompt, showToast]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      loadImageFromBlob(file, file.name);
    }
    e.target.value = '';
  };

  return (
    <div className="app-shell">
      {/* Sleek Single Studio Header */}
      <header className="app-header">
        <div className="header-brand">
          <span className="brand-pin" aria-hidden="true">
            1
          </span>
          <div className="brand-text">
            <h1>Pin-to-Prompt</h1>
            <span className="brand-pill">100% Local · Zero upload</span>
          </div>
        </div>

        <div className="header-controls">
          <button
            type="button"
            className="header-btn primary-subtle"
            onClick={handlePasteButton}
            title="Paste screenshot from clipboard (Cmd+V / Ctrl+V)"
            aria-label="Paste screenshot"
          >
            <ClipboardPaste size={14} />
            <span className="hide-xs">Paste</span>
            <kbd className="kbd hide-mobile">⌘V</kbd>
          </button>

          <button
            type="button"
            className="header-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Upload a screenshot image"
            aria-label="Upload screenshot"
          >
            <Upload size={14} />
            <span className="hide-xs">Upload</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={handleFileChange}
          />

          <button
            type="button"
            className="header-btn"
            onClick={handleLoadSample}
            title="Reload sample SaaS dashboard with 3 demo annotations"
          >
            <Sparkles size={14} />
            <span className="hide-xs">Sample</span>
          </button>

          <button
            type="button"
            className="header-btn"
            onClick={handleClearAll}
            disabled={items.length === 0}
            title="Clear all annotations"
            data-testid="header-clear-pins"
          >
            <Eraser size={14} />
            <span className="hide-mobile">Clear</span>
          </button>

          <button
            type="button"
            className="header-icon-btn"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-label="Toggle theme"
            data-testid="theme-toggle"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      {/* Main Split Studio Workspace */}
      <main className="studio-main">
        <section
          className="canvas-workspace"
          aria-label="Screenshot annotation canvas"
        >
          <CanvasStage
            image={image}
            items={items}
            numberedItems={numberedItems}
            tool={tool}
            colorId={colorId}
            pinSize={pinSize}
            boxNumbered={boxNumbered}
            redactStyle={redactStyle}
            selectedId={selectedId}
            hoveredId={hoveredId}
            popoverId={popoverId}
            zoomMode={zoomMode}
            onSelect={handleCanvasSelect}
            onHover={setHoveredId}
            onClosePopover={() => setPopoverId(null)}
            onAddPin={handleAddPin}
            onAddArrow={handleAddArrow}
            onAddBox={handleAddBox}
            onAddRedact={handleAddRedact}
            onMovePinPreview={handleMovePinPreview}
            onMovePinCommit={handleMovePinCommit}
            onUpdateNote={handleUpdateNote}
            onToggleTag={handleToggleTag}
            onDeleteItem={handleDeleteItem}
            onDropImageFile={(file) => loadImageFromBlob(file, file.name)}
            toolbarSlot={
              <Toolbar
                tool={tool}
                onToolChange={setTool}
                colorId={colorId}
                onColorChange={setColorId}
                pinSize={pinSize}
                onPinSizeChange={setPinSize}
                boxNumbered={boxNumbered}
                onBoxNumberedChange={setBoxNumbered}
                redactStyle={redactStyle}
                onRedactStyleChange={setRedactStyle}
                canUndo={canUndo(history)}
                canRedo={canRedo(history)}
                onUndo={handleUndo}
                onRedo={handleRedo}
                zoomMode={zoomMode}
                onToggleZoom={() =>
                  setZoomMode((z) => (z === 'fit' ? 'actual' : 'fit'))
                }
              />
            }
          />
        </section>

        <PromptPanel
          numberedItems={numberedItems}
          colorId={colorId}
          selectedId={selectedId}
          hoveredId={hoveredId}
          focusRequestTick={focusTick}
          context={context}
          onContextChange={setContext}
          format={format}
          onFormatChange={setFormat}
          generatedPrompt={generatedPrompt}
          onSelect={handlePanelSelect}
          onHover={setHoveredId}
          onUpdateNote={handleUpdateNote}
          onToggleTag={handleToggleTag}
          onReorder={handleReorder}
          onDelete={handleDeleteItem}
          onCopyPng={handleCopyPng}
          onCopyPrompt={handleCopyPrompt}
          onDownloadPng={handleDownloadPng}
          copyPngState={copyPngState}
          copyPromptState={copyPromptState}
          pngCopiedStep={pngCopiedStep}
        />
      </main>

      {/* Floating Glass Toast */}
      {toast && (
        <div
          key={toast.id}
          className={`toast toast-${toast.tone}`}
          role="status"
          aria-live="polite"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default App;
