import React, { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  MapPin,
  Square,
  Trash2,
} from 'lucide-react';
import {
  NumberedAnnotation,
  PIN_COLORS,
  PinColorId,
  PromptFormat,
  QUICK_TAGS,
} from '../types/annotations';

interface PromptPanelProps {
  numberedItems: NumberedAnnotation[];
  colorId: PinColorId;
  selectedId: string | null;
  hoveredId: string | null;
  focusRequestTick: number;
  context: string;
  onContextChange: (value: string) => void;
  format: PromptFormat;
  onFormatChange: (format: PromptFormat) => void;
  generatedPrompt: string;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onUpdateNote: (id: string, note: string) => void;
  onToggleTag: (id: string, tag: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onDelete: (id: string) => void;
  onCopyPng: () => void;
  onCopyPrompt: () => void;
  onDownloadPng: () => void;
  copyPngState: 'idle' | 'working' | 'done';
  copyPromptState: 'idle' | 'done';
  pngCopiedStep: boolean;
}

const FORMAT_TABS: { id: PromptFormat; label: string }[] = [
  { id: 'claude-code', label: 'Claude / Cursor' },
  { id: 'chat', label: 'ChatGPT / Chat' },
  { id: 'github-issue', label: 'GitHub / Linear' },
];

export const PromptPanel: React.FC<PromptPanelProps> = ({
  numberedItems,
  colorId,
  selectedId,
  hoveredId,
  focusRequestTick,
  context,
  onContextChange,
  format,
  onFormatChange,
  generatedPrompt,
  onSelect,
  onHover,
  onUpdateNote,
  onToggleTag,
  onReorder,
  onDelete,
  onCopyPng,
  onCopyPrompt,
  onDownloadPng,
  copyPngState,
  copyPromptState,
  pngCopiedStep,
}) => {
  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const colorSpec = PIN_COLORS[colorId];

  const approxTokens = Math.max(1, Math.round(generatedPrompt.length / 4));

  useEffect(() => {
    if (!selectedId || focusRequestTick === 0) return;
    const rafId = window.requestAnimationFrame(() => {
      const card = cardRefs.current[selectedId];
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [selectedId, focusRequestTick]);

  return (
    <aside className="prompt-panel" aria-label="Paired AI Prompt Builder">
      {/* Section 1: Numbered Pins List */}
      <div className="panel-section pins-section">
        <div className="panel-section-header">
          <div className="section-title-row">
            <h2>Annotations</h2>
            <span className="count-badge">{numberedItems.length}</span>
          </div>
          <span className="section-sub">Hover to highlight</span>
        </div>

        <div className="pins-list" data-testid="pins-list">
          {numberedItems.length === 0 ? (
            <div className="empty-pins-state">
              <p>Click the screenshot to start</p>
              <span>
                Drop a <strong>Pin (P)</strong>, drag an{' '}
                <strong>Arrow (A)</strong>, or draw a{' '}
                <strong>Box (R)</strong> to build a paired prompt.
              </span>
            </div>
          ) : (
            numberedItems.map((item, idx) => {
              const isSelected = selectedId === item.id;
              const isHovered = hoveredId === item.id;
              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    cardRefs.current[item.id] = el;
                  }}
                  className={`pin-card ${isSelected ? 'selected' : ''} ${
                    isHovered ? 'hovered' : ''
                  }`}
                  data-testid={`pin-card-${item.number}`}
                  onMouseEnter={() => onHover(item.id)}
                  onMouseLeave={() => onHover(null)}
                  onClick={() => onSelect(item.id)}
                >
                  <div className="pin-card-head">
                    <div className="pin-card-id">
                      <span
                        className="pin-badge-sm"
                        style={{
                          backgroundColor: colorSpec.fill,
                          color: colorSpec.text,
                        }}
                      >
                        {item.number}
                      </span>
                      <span className="pin-kind-label">
                        {item.kind === 'arrow' ? (
                          <>
                            <ArrowUpRight size={11} /> Arrow {item.number}
                          </>
                        ) : item.kind === 'box' ? (
                          <>
                            <Square size={10} /> Region {item.number}
                          </>
                        ) : (
                          <>
                            <MapPin size={10} /> Pin {item.number}
                          </>
                        )}
                      </span>
                    </div>

                    <div className="pin-card-actions">
                      <button
                        type="button"
                        className="mini-icon-btn"
                        disabled={idx === 0}
                        title="Move up"
                        aria-label={`Move item ${item.number} up`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onReorder(idx, idx - 1);
                        }}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="mini-icon-btn"
                        disabled={idx === numberedItems.length - 1}
                        title="Move down"
                        aria-label={`Move item ${item.number} down`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onReorder(idx, idx + 1);
                        }}
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        className="mini-icon-btn danger"
                        title="Delete"
                        aria-label={`Delete item ${item.number}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(item.id);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  <textarea
                    ref={(el) => {
                      inputRefs.current[item.id] = el;
                    }}
                    className="pin-note-input"
                    data-testid={`pin-note-${item.number}`}
                    rows={3}
                    placeholder="What should change here?"
                    value={item.note}
                    onFocus={() => onSelect(item.id)}
                    onChange={(e) => onUpdateNote(item.id, e.target.value)}
                  />

                  <div className="tag-chips" role="group" aria-label="Quick tags">
                    {QUICK_TAGS.map((tag) => {
                      const active = item.tags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`tag-chip ${active ? 'active' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleTag(item.id, tag);
                          }}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Section 2: Live Prompt Preview + 2-Step Guided Export */}
      <div className="panel-section prompt-builder-section">
        <div className="context-row">
          <label htmlFor="context-input" className="sr-only">
            Optional context or URL
          </label>
          <input
            id="context-input"
            type="text"
            className="context-input"
            placeholder="Optional context (route, component, or constraint)..."
            value={context}
            onChange={(e) => onContextChange(e.target.value)}
          />
        </div>

        <div className="format-bar">
          <div className="format-tabs" role="tablist" aria-label="Prompt format">
            {FORMAT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={format === tab.id}
                data-testid={`format-${tab.id}`}
                className={`format-tab ${format === tab.id ? 'active' : ''}`}
                onClick={() => onFormatChange(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="token-chip" title="Approximate prompt length">
            ~{approxTokens} tok
          </span>
        </div>

        <pre
          className="prompt-preview"
          data-testid="prompt-preview"
          aria-live="polite"
        >
          {generatedPrompt}
        </pre>

        {/* Guided 1-2 Copy Workflow */}
        <div className="export-actions">
          <button
            type="button"
            className={`btn-primary export-main ${
              copyPngState === 'done' ? 'is-done' : ''
            }`}
            data-testid="btn-copy-png"
            onClick={onCopyPng}
            disabled={copyPngState === 'working'}
          >
            {copyPngState === 'done' ? (
              <>
                <Check size={15} />
                <span>PNG Copied</span>
              </>
            ) : (
              <>
                <ImageIcon size={15} />
                <span>
                  {copyPngState === 'working'
                    ? 'Rendering...'
                    : '1. Copy PNG'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className={`btn-secondary ${
              copyPromptState === 'done'
                ? 'is-done'
                : pngCopiedStep
                ? 'is-next-step'
                : ''
            }`}
            data-testid="btn-copy-prompt"
            onClick={onCopyPrompt}
          >
            {copyPromptState === 'done' ? (
              <>
                <Check size={15} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={14} />
                <span>2. Copy Prompt</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="btn-icon-outline"
            data-testid="btn-download-png"
            onClick={onDownloadPng}
            title="Download pin-to-prompt.png"
            aria-label="Download PNG"
          >
            <Download size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
};
