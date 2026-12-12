export const OVERLAY_CSS = `
/* Shadow host declarations need inner-context priority even on pages that
   globally restyle divs. State is controlled by attributes on the host. */
:host {
  all: initial !important;
  display: block !important;
  position: fixed !important;
  inset: 0 !important;
  z-index: 2147483647 !important;
  pointer-events: none !important;
  direction: ltr !important;
}
:host([hidden]), :host::before, :host::after { display: none !important }
/* Opacity hides every child without blurring the newly focused note input. */
:host([data-capture]) { opacity: 0 !important }
.ptp-layer {
  --accent: #ff805b;
  --green: #67dfaf;
  --ink: #27140e;
  --text: #faf9fc;
  --muted: #b0b0ba;
  --line: #ffffff20;
  --shadow: 0 0 0 1px #08080c55, 0 3px 8px #0003, 0 15px 38px #0004;
  position: fixed;
  inset: 0;
  overflow: clip;
  color-scheme: dark;
  color: var(--text);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  user-select: none;
}
*, *::before, *::after { box-sizing: border-box }
button, textarea { font: inherit; color: inherit; border: 0; background: transparent; padding: 0; margin: 0 }
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color .15s, color .15s, scale .15s, box-shadow .15s;
}
button:disabled { opacity: .48; cursor: default }
button:enabled:hover { background-color: #ffffff12 }
button:enabled:active { scale: .96 }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }
.ptp-dock, .ptp-popover, .ptp-target-menu, .ptp-hover-pill, .ptp-toast {
  position: fixed;
  width: max-content;
  max-width: calc(100% - 16px);
  background: #1c1c21;
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  border-radius: 15px;
}
.ptp-dock, .ptp-popover, .ptp-pin, .ptp-redact-box { pointer-events: auto }
.ptp-hover-box, .ptp-pin-ring {
  position: fixed;
  border: 1.5px solid var(--accent);
  box-shadow: 0 0 0 1px #43170644;
  border-radius: 5px;
  background: #ff805b12;
}
.ptp-hover-box { display: none; background: #ff805b1a }
.ptp-hover-pill {
  display: none;
  align-items: center;
  gap: 9px;
  padding: 6px 10px;
  border-radius: 8px;
  font: 12px/16px ui-monospace, monospace;
  color: #ff9a79;
  white-space: nowrap;
  max-width: min(440px, 100% - 16px);
}
.ptp-hover-pill span, .ptp-popover-tag, .ptp-target-label, .ptp-target-option-title, .ptp-target-option-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ptp-hover-pill small { color: #e2e2e8; font: 11px/16px system-ui; padding-left: 9px; border-left: 1px solid var(--line) }
.ptp-pin-ring { border-style: dashed; background: transparent }
.ptp-region { border-width: 2px; border-radius: 2px; background: #ff805b0d; pointer-events: none }
.ptp-pin-ring.is-resolved { border-color: var(--green) }
.ptp-pin, .ptp-popover-num {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  background: var(--accent);
  color: var(--ink);
  font: 700 13px/1 Arial, sans-serif;
  border-radius: 50%;
  font-variant-numeric: tabular-nums;
}
.ptp-pin {
  position: fixed;
  translate: -50% -50%;
  box-shadow: 0 0 0 2px white, 0 0 0 3px #201916e6, 0 3px 9px 2px #0005;
  z-index: 1;
}
.ptp-pin.is-resolved, .ptp-popover-num.is-resolved { background: var(--green); color: #102a20 }
.ptp-pin:hover, .ptp-pin.is-active { scale: 1.12; z-index: 2 }
.ptp-pin:enabled:hover { background-color: #ffa487 }
.ptp-pin.is-resolved:enabled:hover { background-color: #94f4cd }
.ptp-pin.is-active { box-shadow: 0 0 0 2px white, 0 0 0 3px #201916, 0 0 0 7px #ff805b55, 0 5px 15px #0006 }
.ptp-popover {
  display: none;
  z-index: 5;
  width: 340px;
  max-height: calc(100% - 16px);
  overflow: auto;
  overscroll-behavior: contain;
  animation: appear .14s ease-out;
}
.ptp-popover-head, .ptp-popover-foot, .ptp-popover-meta {
  display: flex;
  align-items: center;
  gap: 9px;
  justify-content: space-between;
  min-width: 0;
}
.ptp-popover-head { padding: 11px 11px 0 14px }
.ptp-popover-num { flex: none; width: 22px; height: 22px; font-size: 12px }
.ptp-popover-tag { background: #ffffff0a; padding: 3px 7px; color: #dddde5; border-radius: 5px; font: 12px/16px ui-monospace, monospace }
.ptp-icon-btn { color: var(--muted); width: 28px; height: 28px; flex: none; border-radius: 6px }
.is-danger:enabled:hover { color: #ff9d90; background: #ff686819 }
.ptp-note-input {
  width: 100%;
  display: block;
  padding: 10px 15px 14px;
  font-size: 14px;
  line-height: 21px;
  min-height: 66px;
  max-height: min(38vh, 230px);
  resize: none;
  outline: none;
  user-select: text;
}
.ptp-note-input::placeholder { color: #9999a4 }
.ptp-resolution-banner { margin: 0 14px 12px; color: var(--green); overflow-wrap: anywhere; max-height: 22vh; overflow: auto }
.ptp-popover-foot { border-top: 1px solid var(--line); padding: 9px 11px 9px 14px; gap: 6px }
.ptp-hint { font-size: 11px; color: var(--muted); line-height: 1.6 }
.ptp-hint b { font-weight: 600; color: #e7e7ec; white-space: nowrap }
.ptp-dock {
  z-index: 3;
  inset: auto 0 22px;
  margin: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-wrap: wrap;
  padding: 7px;
  font-size: 12px;
}
.ptp-start-hint { padding: 0 6px; color: #dbdbe3 }
.ptp-drag-handle { touch-action: none; cursor: grab; padding: 9px 5px; display: flex; color: #93939e }
.ptp-drag-handle:active { cursor: grabbing }
.ptp-status-pill {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: #ffffff0b;
  border-radius: 20px;
  padding: 6px 10px;
}
.ptp-dot, .ptp-target-option-dot { width: 7px; height: 7px; border-radius: 50%; background: #90909b; flex: none }
.is-connected, .is-live { background: var(--green); box-shadow: 0 0 0 3px #67dfaf14 }
.is-unauthorized, .is-idle { background: #ffca75 }
.ptp-divider { height: 20px; width: 1px; background: var(--line); margin: 0 4px }
.ptp-dock-btn, .ptp-save-btn { height: 34px; padding: 0 10px; white-space: nowrap; border-radius: 9px }
.ptp-dock-btn.is-icon { width: 34px; padding: 0; color: var(--muted) }
.ptp-dock-btn.is-active { background: #ff805b26; color: #ff9c7d }
.ptp-save-btn, .ptp-dock-btn.is-primary {
  background: var(--accent) linear-gradient(#ffffff16, transparent);
  color: var(--ink);
  box-shadow: inset 0 1px #ffffff38, 0 1px 3px #0003;
}
.ptp-save-btn { height: 29px; font-size: 12px }
.ptp-save-btn:enabled:hover, .ptp-dock-btn.is-primary:enabled:hover { background-color: #ff9776 }
.ptp-save-btn:focus-visible, .ptp-dock-btn.is-primary:focus-visible { outline-color: var(--ink) }
.ptp-send-btn.is-success { background: var(--green); opacity: 1 }
.ptp-send-btn[aria-busy=true] { opacity: 1 }
.ptp-send-btn[aria-busy=true]::before {
  content: ''; width: 12px; height: 12px; border: 1.5px solid #27140e44;
  border-top-color: currentColor; border-radius: 50%; animation: spin .65s linear infinite;
}
.ptp-done-btn, .ptp-target-trigger { background-color: #ffffff0c; border: 1px solid var(--line) }
.ptp-copy-btn { min-width: 77px }
.ptp-layer.is-redacting { pointer-events: auto; cursor: crosshair }
.ptp-redact-preview, .ptp-redact-box {
  position: fixed;
  border: 1.5px dashed #ffbb88;
  background: repeating-linear-gradient(-45deg,#16161a99 0 4px,#17171bbb 4px 8px);
  box-shadow: 0 0 0 1px #231d1b99;
  backdrop-filter: blur(12px);
  border-radius: 5px;
}
.ptp-redact-preview { display: none }
.ptp-redact-label {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: white;
  font: 600 11px/1 system-ui;
  text-shadow: 0 1px 3px black;
}
.ptp-redact-remove {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 23px;
  height: 23px;
  font-size: 17px;
  background: #201e23;
  border: 1px solid #ffbb88;
  border-radius: 6px;
  opacity: 0;
}
.ptp-redact-box:hover button, .ptp-redact-remove:focus-visible { opacity: 1; background: #34231e }
.ptp-target-trigger { max-width: min(175px, 70vw) }
.ptp-target-trigger svg { flex: none }
.ptp-target-trigger.is-targeted, .ptp-target-picker.is-open .ptp-target-trigger { color: #ffab8e }
.ptp-target-chevron { transition: rotate .15s }
.ptp-target-picker.is-open .ptp-target-chevron { rotate: 180deg }
.ptp-target-menu {
  display: none;
  padding: 6px;
  width: 288px;
  overflow-y: auto;
  overscroll-behavior: contain;
  text-align: left;
  border-radius: 13px;
}
.ptp-target-menu.is-open { display: block; animation: appear .14s ease-out }
.ptp-target-option {
  display: flex;
  width: 100%;
  justify-content: space-between;
  padding: 9px 10px;
  border-radius: 8px;
  text-align: left;
}
.ptp-target-option.is-selected { color: #ffab8e; background: #ff805b10 }
.ptp-target-option-main { min-width: 0 }
.ptp-target-option-row { display: flex; gap: 8px; align-items: center; font-size: 13px }
.ptp-target-option-sub { display: block; color: var(--muted); font-weight: 400; margin-top: 2px; font-size: 11px }
.ptp-target-menu-divider { height: 1px; background: var(--line); margin: 5px }
.ptp-target-empty { color: var(--muted); padding: 10px; overflow-wrap: anywhere }
.ptp-toast {
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 12px;
  padding: 10px 15px;
  overflow-wrap: anywhere;
  border-radius: 12px;
  opacity: 0;
  translate: 0 4px;
  visibility: hidden;
  transition: opacity .16s, translate .16s, visibility .16s;
}
.ptp-toast.is-visible { opacity: 1; translate: 0; visibility: visible }
.ptp-toast::before { content: ''; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--accent) }
.ptp-toast.is-success::before { background: var(--green) }
@keyframes spin { to { rotate: 360deg } }
@keyframes appear { from { opacity: 0; translate: 0 3px } }
@media (max-width: 650px) {
  .ptp-dock { bottom: 8px; gap: 3px }
  .ptp-divider { display: none }
  .ptp-dock-btn { padding: 0 7px }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before { animation: none !important; transition: none !important }
}
`;
