import { DEFAULT_BRIDGE_URL, type BridgeHealthResult, type ExtensionSettings } from '../shared/types';

const statusBadge = document.getElementById('status-badge') as HTMLSpanElement;
const toggleBtn = document.getElementById('toggle-btn') as HTMLButtonElement;
const toggleLabel = document.getElementById('toggle-label') as HTMLSpanElement;
const pageHint = document.getElementById('page-hint') as HTMLParagraphElement;
const countsRow = document.getElementById('counts-row') as HTMLDivElement;
const openCountEl = document.getElementById('open-count') as HTMLElement;
const resolvedCountEl = document.getElementById('resolved-count') as HTMLElement;
const serverUrlInput = document.getElementById('server-url') as HTMLInputElement;
const tokenInput = document.getElementById('token-input') as HTMLInputElement;
const revealBtn = document.getElementById('reveal-btn') as HTMLButtonElement;
const saveBtn = document.getElementById('save-btn') as HTMLButtonElement;
const saveFeedback = document.getElementById('save-feedback') as HTMLSpanElement;
const copyCmdBtn = document.getElementById('copy-cmd-btn') as HTMLButtonElement;
const setupCmdEl = document.getElementById('setup-cmd') as HTMLPreElement;

function renderHealth(health: BridgeHealthResult): void {
  statusBadge.className = `badge is-${health.status}`;
  if (health.status === 'connected') {
    statusBadge.textContent = 'Connected';
    countsRow.hidden = false;
    openCountEl.textContent = String(health.openCount);
    resolvedCountEl.textContent = String(health.resolvedCount);
    saveFeedback.className = 'feedback is-ok';
    saveFeedback.textContent = 'Bridge connected.';
  } else if (health.status === 'unauthorized') {
    statusBadge.textContent = 'Invalid token';
    countsRow.hidden = true;
    saveFeedback.className = 'feedback is-err';
    saveFeedback.textContent = health.error || 'Token mismatch.';
  } else if (health.status === 'unconfigured') {
    statusBadge.textContent = 'Pair token';
    countsRow.hidden = true;
    saveFeedback.className = 'feedback';
    saveFeedback.textContent = 'Paste your pairing token to enable Send to Agent.';
  } else {
    statusBadge.textContent = 'Offline';
    countsRow.hidden = true;
    saveFeedback.className = 'feedback is-err';
    saveFeedback.textContent = health.error || 'Local MCP server offline.';
  }
}

async function init(): Promise<void> {
  const [settings, tabState, health] = await Promise.all([
    chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }) as Promise<ExtensionSettings>,
    chrome.runtime.sendMessage({ type: 'GET_ACTIVE_TAB_STATE' }) as Promise<{
      active: boolean;
      pinCount: number;
      supported: boolean;
    }>,
    chrome.runtime.sendMessage({ type: 'BRIDGE_HEALTH' }) as Promise<BridgeHealthResult>,
  ]);

  serverUrlInput.value = settings?.serverUrl || DEFAULT_BRIDGE_URL;
  tokenInput.value = settings?.token || '';

  if (!tabState?.supported) {
    toggleBtn.disabled = true;
    toggleLabel.textContent = 'Open a web page to pin';
    pageHint.textContent = 'Chrome restricts extensions on browser-internal pages.';
  } else if (tabState.active) {
    toggleBtn.classList.add('is-active');
    toggleLabel.textContent = 'Exit Pin Mode';
  } else {
    toggleLabel.textContent = 'Start Pin Mode';
  }

  if (health) {
    renderHealth(health);
  }
}

toggleBtn.addEventListener('click', async () => {
  const res = (await chrome.runtime.sendMessage({ type: 'TOGGLE_ACTIVE_TAB' })) as {
    ok?: boolean;
    active?: boolean;
    error?: string;
  };
  if (res?.ok) {
    window.close();
  } else if (res?.error) {
    pageHint.textContent = res.error;
  }
});

revealBtn.addEventListener('click', () => {
  const isHidden = tokenInput.type === 'password';
  tokenInput.type = isHidden ? 'text' : 'password';
  revealBtn.textContent = isHidden ? 'Hide' : 'Show';
});

saveBtn.addEventListener('click', async () => {
  saveBtn.disabled = true;
  saveFeedback.className = 'feedback';
  saveFeedback.textContent = 'Checking...';
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      settings: {
        serverUrl: serverUrlInput.value.trim() || DEFAULT_BRIDGE_URL,
        token: tokenInput.value.trim(),
      },
    })) as { settings: ExtensionSettings; health: BridgeHealthResult };

    if (res?.settings) {
      serverUrlInput.value = res.settings.serverUrl;
    }
    if (res?.health) {
      renderHealth(res.health);
    }
  } finally {
    saveBtn.disabled = false;
  }
});

copyCmdBtn.addEventListener('click', async () => {
  const cmd = setupCmdEl.textContent?.trim() || '';
  try {
    await navigator.clipboard.writeText(cmd);
    copyCmdBtn.textContent = 'Copied ✓';
    setTimeout(() => {
      copyCmdBtn.textContent = 'Copy';
    }, 1500);
  } catch {
    copyCmdBtn.textContent = 'Failed';
  }
});

void init();
