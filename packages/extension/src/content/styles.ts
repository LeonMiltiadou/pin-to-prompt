export const OVERLAY_CSS = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

* {
  box-sizing: border-box;
}

.ptp-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
}

/* Hover highlight */
.ptp-hover-box {
  position: fixed;
  pointer-events: none;
  border: 2px solid #f05a28;
  background: rgba(240, 90, 40, 0.08);
  border-radius: 4px;
  transition: top 45ms ease-out, left 45ms ease-out, width 45ms ease-out, height 45ms ease-out;
  display: none;
}

.ptp-hover-pill {
  position: fixed;
  pointer-events: none;
  background: #0f172a;
  color: #f8fafc;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  padding: 5px 8px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
  white-space: nowrap;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  display: none;
}

/* Blur / Redaction boxes */
.ptp-redact-box {
  position: fixed;
  pointer-events: auto;
  border: 2px solid #f59e0b;
  background: repeating-linear-gradient(
    -45deg,
    #0f172a,
    #0f172a 8px,
    #1e293b 8px,
    #1e293b 16px
  );
  border-radius: 4px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
}

.ptp-redact-label {
  position: absolute;
  top: 4px;
  left: 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #fbbf24;
  pointer-events: none;
}

.ptp-redact-remove {
  position: absolute;
  top: -10px;
  right: -10px;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1.5px solid #ffffff;
  background: #0f172a;
  color: #f8fafc;
  font-size: 12px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}

.ptp-redact-remove:hover {
  background: #ef4444;
}

.ptp-redact-preview {
  position: fixed;
  pointer-events: none;
  border: 2px dashed #f59e0b;
  background: rgba(15, 23, 42, 0.55);
  border-radius: 4px;
  display: none;
}

/* Numbered pin badges */
.ptp-pin {
  position: fixed;
  transform: translate(-50%, -50%);
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: #f05a28;
  color: #ffffff;
  border: 2.5px solid #ffffff;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(15, 23, 42, 0.35);
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
  user-select: none;
  transition: transform 100ms ease, background-color 120ms ease;
  padding: 0;
}

.ptp-pin:hover,
.ptp-pin.is-active {
  transform: translate(-50%, -50%) scale(1.12);
}

.ptp-pin.is-resolved {
  background: #10b981;
}

.ptp-pin-ring {
  position: fixed;
  pointer-events: none;
  border: 1.5px dashed rgba(240, 90, 40, 0.55);
  border-radius: 4px;
}

.ptp-pin-ring.is-resolved {
  border-color: rgba(16, 185, 129, 0.55);
}

/* Inline note popover */
.ptp-popover {
  position: fixed;
  width: 296px;
  background: #0f172a;
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 12px;
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.25);
  padding: 12px;
  pointer-events: auto;
  display: none;
  z-index: 10;
}

.ptp-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.ptp-popover-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.ptp-popover-num {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: #f05a28;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ptp-popover-num.is-resolved {
  background: #10b981;
}

.ptp-popover-tag {
  font-size: 11px;
  font-weight: 500;
  color: #94a3b8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ptp-icon-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: #94a3b8;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  flex-shrink: 0;
}

.ptp-icon-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #f8fafc;
}

.ptp-icon-btn.is-danger:hover {
  background: rgba(239, 68, 68, 0.18);
  color: #fca5a5;
}

.ptp-note-input {
  width: 100%;
  min-height: 68px;
  max-height: 150px;
  resize: vertical;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: #1e293b;
  color: #f8fafc;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.45;
  padding: 8px 10px;
  outline: none;
}

.ptp-note-input:focus {
  border-color: #f05a28;
  box-shadow: 0 0 0 2px rgba(240, 90, 40, 0.25);
}

.ptp-note-input::placeholder {
  color: #64748b;
}

.ptp-resolution-banner {
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.35);
  color: #a7f3d0;
  font-size: 11.5px;
  line-height: 1.35;
}

.ptp-popover-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  gap: 8px;
}

.ptp-hint {
  font-size: 11px;
  color: #64748b;
}

.ptp-save-btn {
  appearance: none;
  border: none;
  background: #f05a28;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 7px;
  cursor: pointer;
}

.ptp-save-btn:hover {
  background: #ea4d1a;
}

/* Floating bottom-right dock */
.ptp-dock {
  position: fixed;
  right: 20px;
  bottom: 20px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 8px 0 6px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.94);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(0, 0, 0, 0.2);
  color: #f8fafc;
  pointer-events: auto;
  user-select: none;
  z-index: 20;
}

.ptp-drag-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 28px;
  color: #64748b;
  cursor: grab;
  flex-shrink: 0;
}

.ptp-drag-handle:active {
  cursor: grabbing;
  color: #cbd5e1;
}

.ptp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 6px 0 2px;
  font-size: 12px;
  font-weight: 600;
  color: #e2e8f0;
  white-space: nowrap;
}

.ptp-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #64748b;
  flex-shrink: 0;
}

.ptp-dot.is-connected {
  background: #10b981;
  box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.22);
}

.ptp-dot.is-unauthorized {
  background: #f59e0b;
}

.ptp-divider {
  width: 1px;
  height: 18px;
  background: rgba(255, 255, 255, 0.14);
  margin: 0 2px;
}

.ptp-dock-btn {
  appearance: none;
  border: none;
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #f1f5f9;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 110ms ease, opacity 110ms ease;
}

.ptp-dock-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}

.ptp-dock-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.ptp-dock-btn.is-primary {
  background: #f05a28;
  color: #ffffff;
}

.ptp-dock-btn.is-primary:hover:not(:disabled) {
  background: #ea4d1a;
}

.ptp-dock-btn.is-active {
  background: rgba(245, 158, 11, 0.22);
  color: #fcd34d;
  box-shadow: inset 0 0 0 1px rgba(245, 158, 11, 0.5);
}

.ptp-dock-btn.is-icon {
  width: 30px;
  padding: 0;
  justify-content: center;
}

.ptp-dock-btn.is-success,
.ptp-dock-btn.is-success:disabled {
  background: #10b981;
  color: #ffffff;
  opacity: 1;
}

/* Opt-in target picker (rendered only when bridge targets webhook is enabled) */
.ptp-target-picker {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.ptp-target-trigger {
  max-width: 176px;
  padding: 0 9px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.14);
}

.ptp-target-trigger.is-targeted {
  background: rgba(240, 90, 40, 0.18);
  border-color: rgba(240, 90, 40, 0.45);
  color: #fed7aa;
}

.ptp-target-trigger.is-targeted:hover:not(:disabled) {
  background: rgba(240, 90, 40, 0.26);
}

.ptp-target-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 120px;
}

.ptp-target-chevron {
  flex-shrink: 0;
  opacity: 0.72;
  transition: transform 120ms ease;
}

.ptp-target-picker.is-open .ptp-target-chevron {
  transform: rotate(180deg);
}

.ptp-target-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 10px);
  min-width: 248px;
  max-width: 310px;
  max-height: 280px;
  overflow-y: auto;
  padding: 5px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.98);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(0, 0, 0, 0.25);
  display: none;
  flex-direction: column;
  gap: 2px;
  z-index: 30;
}

.ptp-target-menu.is-open {
  display: flex;
}

.ptp-target-menu.is-below {
  bottom: auto;
  top: calc(100% + 10px);
}

.ptp-target-menu-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.1);
  margin: 4px 6px;
}

.ptp-target-option {
  appearance: none;
  border: none;
  background: transparent;
  color: #f8fafc;
  width: 100%;
  text-align: left;
  padding: 7px 9px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  font-family: inherit;
  transition: background-color 100ms ease;
}

.ptp-target-option:hover {
  background: rgba(255, 255, 255, 0.1);
}

.ptp-target-option.is-selected {
  background: rgba(240, 90, 40, 0.18);
}

.ptp-target-option-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ptp-target-option-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.ptp-target-option-title {
  font-size: 12px;
  font-weight: 600;
  color: #f8fafc;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ptp-target-option-sub {
  font-size: 11px;
  color: #94a3b8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ptp-target-option-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #64748b;
  flex-shrink: 0;
}

.ptp-target-option-dot.is-live {
  background: #10b981;
}

.ptp-target-option-dot.is-idle {
  background: #f59e0b;
}

.ptp-target-option-check {
  font-size: 12px;
  font-weight: 700;
  color: #fb923c;
  flex-shrink: 0;
  line-height: 1.4;
}

.ptp-target-empty {
  padding: 6px 9px;
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.35;
}

.ptp-toast {
  position: fixed;
  right: 20px;
  bottom: 72px;
  max-width: min(460px, calc(100vw - 40px));
  padding: 7px 12px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.96);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  font-size: 12px;
  font-weight: 500;
  pointer-events: none;
  display: none;
  z-index: 25;
}
`;
