import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  getFreePort,
  launchChromiumWithExtension,
  makeTempDir,
  parsePngDimensions,
  removeDirSafe,
  runBuiltCli,
  startBuiltDaemon,
  startSampleAppServer,
  type DaemonHandle,
  type ExtensionBrowserHandle,
  type SampleAppHandle,
} from './helpers.js';

test.describe('Real Chromium + Unpacked MV3 Extension + Live MCP Daemon E2E', () => {
  let tempRoot: string;
  let daemon: DaemonHandle | null = null;
  let sampleApp: SampleAppHandle | null = null;
  let browser: ExtensionBrowserHandle | null = null;

  test.beforeEach(() => {
    tempRoot = makeTempDir('ptp-e2e-ext-');
  });

  test.afterEach(async () => {
    if (browser) {
      await browser.close().catch(() => {});
      browser = null;
    }
    if (daemon) {
      await daemon.stop().catch(() => {});
      daemon = null;
    }
    if (sampleApp) {
      await sampleApp.close().catch(() => {});
      sampleApp = null;
    }
    removeDirSafe(tempRoot);
  });

  test('1-click /pair#<nonce>, Pin Mode + Esc cancel + redaction + Send to Agent -> Streamable HTTP MCP get_pins/resolve_pins/clear_pins + standalone Copy', async () => {
    const port = await getFreePort();
    const homeDir = `${tempRoot}/home`;
    const storeDir = `${tempRoot}/store`;
    const userDataDir = `${tempRoot}/chrome-profile`;

    sampleApp = await startSampleAppServer();
    daemon = await startBuiltDaemon({ port, storeDir, homeDir });
    browser = await launchChromiumWithExtension(userDataDir, 2);

    const { context, extensionId } = browser;
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: new URL(sampleApp.url).origin,
    });

    // 1. Obtain a real single-use /pair#<nonce> link from the built CLI reusing our running daemon
    const pairCli = await runBuiltCli(['pair', '--no-open', '--port', String(port)], {
      HOME: homeDir,
      USERPROFILE: homeDir,
      PIN_TO_PROMPT_DIR: storeDir,
    });
    expect(pairCli.code).toBe(0);
    expect(pairCli.stdout).toContain('Reusing running bridge');
    const pairMatch = new RegExp(`(http://127\\.0\\.0\\.1:${port}/pair#([a-f0-9]{32}))`).exec(pairCli.stdout);
    expect(pairMatch).toBeTruthy();
    const pairUrl = pairMatch![1];

    // 2. Open /pair#<nonce> in Chromium -> extension auto-pairs in 1 click and strips nonce from URL hash
    const pairPage = await context.newPage();
    await pairPage.setViewportSize({ width: 720, height: 510 });
    await pairPage.goto(pairUrl, { waitUntil: 'domcontentloaded' });
    await expect(pairPage.locator('#ptp-pair-root')).toHaveAttribute('data-state', 'paired');
    await expect(pairPage.locator('#ptp-pair-title')).toHaveText('Extension paired');
    await expect(pairPage.locator('#ptp-pair-message')).toContainText('You can close this tab');
    await pairPage.screenshot({ path: test.info().outputPath('paired.png') });
    const strippedHash = await pairPage.evaluate(() => window.location.hash);
    expect(strippedHash).toBe('');
    await pairPage.close();

    // 3. Reusing the exact same single-use nonce must be rejected cleanly
    const reusePage = await context.newPage();
    await reusePage.setViewportSize({ width: 720, height: 510 });
    await reusePage.goto(pairUrl, { waitUntil: 'domcontentloaded' });
    await expect(reusePage.locator('#ptp-pair-root')).toHaveAttribute('data-state', 'error');
    await expect(reusePage.locator('#ptp-pair-title')).toContainText('Pairing failed');
    await expect(reusePage.locator('.retry')).toContainText('npx -y pin-to-prompt-mcp pair');
    await reusePage.screenshot({ path: test.info().outputPath('retry.png') });
    await reusePage.close();

    // 4. Open extension popup and confirm green "Connected" badge + configured Bridge URL
    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });
    await expect(popupPage.locator('#status-badge')).toHaveText('Connected');
    await expect(popupPage.locator('#server-url')).toHaveValue(daemon.baseUrl);
    await expect(popupPage.locator('#open-count')).toHaveText('0');

    // 5. Open the real sample app (light + dark sections + fake secret + console error)
    const appPage = await context.newPage();
    await appPage.setViewportSize({ width: 1100, height: 600 });
    const capture = (name: string) => appPage.screenshot({
      path: test.info().outputPath(name + '.png'), animations: 'disabled',
    });
    await appPage.goto(sampleApp.url, { waitUntil: 'load' });
    await appPage.bringToFront();

    // Activate Pin Mode through the extension's real TOGGLE_ACTIVE_TAB message flow
    const toggleRes = await popupPage.evaluate(async () => {
      return (await chrome.runtime.sendMessage({ type: 'TOGGLE_ACTIVE_TAB' })) as {
        ok?: boolean;
        active?: boolean;
      };
    });
    expect(toggleRes.ok).toBe(true);
    expect(toggleRes.active).toBe(true);

    // Wait for floating dock to mount and report green bridge connection
    const dock = appPage.locator('#pin-to-prompt-root .ptp-dock');
    await expect(dock).toBeVisible();
    await expect(appPage.locator('#pin-to-prompt-root .ptp-dot.is-connected')).toBeVisible();

    // Trigger a real console.error inside the live page so main-bridge.js captures it
    await appPage.evaluate(() => {
      (window as unknown as { __triggerSampleConsoleError: () => void }).__triggerSampleConsoleError();
    });

    // A site may target the extension host, even with important rules.
    await appPage.addStyleTag({ content: `
      #pin-to-prompt-root { display: none !important; color: red !important; font-size: 80px !important }
      #billing-header { background: white }
      #api-settings-card { background: black }
    ` });
    for (const [section, selector] of [['light', '#upgrade-btn'], ['dark', '#dark-webhook-btn']]) {
      await appPage.locator(selector).hover();
      const pill = appPage.locator('.ptp-hover-pill');
      await expect(pill).toContainText(selector);
      await expect(pill).toHaveText(/\d+ × \d+/);
      await expect(pill).toBeInViewport({ ratio: 1 });
      await capture(section);
    }

    // Attach production and development React fiber shapes to the two live DOM targets.
    await appPage.evaluate(() => {
      Object.assign(document.querySelector('#upgrade-btn')!, {
        __reactFiber$test: { type: 'button', return: { type: function dd() {} } },
      });
      Object.assign(document.querySelector('#dark-webhook-btn')!, {
        __reactFiber$test: { type: 'button', return: { type: function CheckoutButton() {} } },
      });
    });

    // 6. Drop Pin #1 on the light section CTA button and save with Enter
    await appPage.locator('#upgrade-btn').click({ position: { x: 5, y: 5 } });
    const noteInput = appPage.locator('#pin-to-prompt-root .ptp-note-input');
    await expect(noteInput).toBeVisible();
    await noteInput.fill('Align CTA button vertically with billing heading');
    await noteInput.press('Enter');
    await expect(appPage.locator('#pin-to-prompt-root .ptp-count')).toHaveText('1 pin');

    // 7. Click an accidental element and cancel with Esc -> zero stray pin left behind
    await appPage.locator('#pricing-note').click();
    await expect(noteInput).toBeVisible();
    await noteInput.press('Escape');
    await expect(noteInput).toBeHidden();
    await expect(appPage.locator('#pin-to-prompt-root .ptp-count')).toHaveText('1 pin');
    await expect(appPage.locator('#pin-to-prompt-root .ptp-pin')).toHaveCount(1);

    // 8. Drop Pin #2 on the dark section button and click Save
    await appPage.locator('#dark-webhook-btn').click({ position: { x: 5, y: 5 } });
    await expect(noteInput).toBeVisible();
    await noteInput.fill('Increase text contrast on the dark webhook button');
    await appPage.locator('#pin-to-prompt-root .ptp-save-btn').click();
    await expect(appPage.locator('#pin-to-prompt-root .ptp-count')).toHaveText('2 pins');
    await expect(appPage.locator('#pin-to-prompt-root .ptp-pin')).toHaveCount(2);

    // 9. Enable Blur mode and drag across the fake API key region to pixelate it
    const blurBtn = appPage.locator('#pin-to-prompt-root .ptp-blur-btn');
    await blurBtn.click();
    await expect(blurBtn).toHaveClass(/is-active/);

    const secretBox = await appPage.locator('#secret-api-key').boundingBox();
    expect(secretBox).toBeTruthy();
    const dragStartX = secretBox!.x - 6;
    const dragStartY = secretBox!.y - 6;
    const dragEndX = secretBox!.x + secretBox!.width + 6;
    const dragEndY = secretBox!.y + secretBox!.height + 6;

    await appPage.mouse.move(dragStartX, dragStartY);
    await appPage.mouse.down();
    await appPage.mouse.move(dragEndX, dragEndY, { steps: 6 });
    await appPage.mouse.up();

    await expect(appPage.locator('#pin-to-prompt-root .ptp-redact-box')).toHaveCount(1);
    // Exit blur mode -> stale blur instruction toast clears immediately
    await blurBtn.click();
    await expect(blurBtn).not.toHaveClass(/is-active/);
    await expect(appPage.locator('#pin-to-prompt-root .ptp-toast')).toBeHidden();

    // Editing a marker never drops a second pin. Esc restores the saved note.
    await appPage.getByRole('button', { name: 'Edit pin 2' }).click();
    await expect(noteInput).toBeFocused();
    await expect(noteInput).toHaveValue('Increase text contrast on the dark webhook button');
    await capture('note');
    await noteInput.press('Shift+Enter');
    await noteInput.pressSequentially('Keep the same size.');
    await expect(noteInput).toHaveValue(/\nKeep the same size/);
    await noteInput.press('Escape');
    await expect(appPage.locator('.ptp-pin')).toHaveCount(2);
    await capture('dock');

    // 10. Click Send to Agent (real captureVisibleTab + OffscreenCanvas compositing + POST /pins)
    await expect(appPage.locator('#pin-to-prompt-root .ptp-target-picker')).toHaveCount(0);
    const sendBtn = appPage.locator('#pin-to-prompt-root .ptp-send-btn');
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();
    await expect(appPage.locator('#pin-to-prompt-root .ptp-toast')).toContainText('Sent as #1 · Copied "Check pin-to-prompt batch #1 (get_pins) and fix the pins."');
    const autoCopiedPointer = await appPage.evaluate(() => navigator.clipboard.readText());
    expect(autoCopiedPointer).toBe('Check pin-to-prompt batch #1 (get_pins) and fix the pins.');

    await capture('sent');
    await appPage.locator('.ptp-toast').screenshot({ path: test.info().outputPath('toast.png'), animations: 'disabled' });
    // 11. Verify /mcp enforces auth (401 without valid auth) and rejects evil cross-origin (403)
    const unauthMcp = await fetch(`${daemon.baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    expect(unauthMcp.status).toBe(401);

    const badTokenMcp = await fetch(`${daemon.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer invalid-token',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    expect(badTokenMcp.status).toBe(401);

    const evilOriginMcp = await fetch(`${daemon.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        Authorization: `Bearer ${daemon.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }),
    });
    expect(evilOriginMcp.status).toBe(403);

    // 12. Connect real Streamable HTTP MCP client and verify get_pins output + annotated PNG
    const client = new Client({ name: 'e2e-streamable-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${daemon.baseUrl}/mcp`), {
      requestInit: {
        headers: { Authorization: `Bearer ${daemon.token}` },
      },
    });
    await client.connect(transport);

    try {
      const listed = await client.listTools();
      expect(listed.tools.map((t) => t.name).sort()).toEqual(['clear_pins', 'get_pins', 'resolve_pins']);

      const getRes = await client.callTool({
        name: 'get_pins',
        arguments: { status: 'open', includeScreenshot: true },
      });

      const content = getRes.content as Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
      expect(content).toHaveLength(2);
      expect(content[0].type).toBe('text');

      const reportText = content[0].text || '';
      expect(reportText).toContain('Align CTA button vertically with billing heading');
      expect(reportText).toContain('Increase text contrast on the dark webhook button');
      expect(reportText.match(/\*\*Component:\*\* .+/g)).toEqual(['**Component:** `CheckoutButton`']);
      expect(reportText).toContain('#upgrade-btn');
      expect(reportText).toContain('#dark-webhook-btn');
      expect(reportText).toContain('Upgrade to Pro');
      expect(reportText).toContain('Configure Webhooks');
      expect(reportText).toContain('rgb(37, 99, 235)');
      expect(reportText).toContain('BillingAPIError: Failed to load invoice summary (HTTP 503)');

      expect(content[1].type).toBe('image');
      expect(content[1].mimeType).toBe('image/png');
      expect(content[1].data).toBeTruthy();

      const pngBytes = Buffer.from(content[1].data!, 'base64');
      writeFileSync(test.info().outputPath('annotated.png'), pngBytes);
      expect(pngBytes.length).toBeGreaterThan(5_000);
      const dims = parsePngDimensions(pngBytes);
      expect(dims.width).toBeGreaterThanOrEqual(800);
      expect(dims.height).toBeGreaterThanOrEqual(500);

      // Verify pixelation border (amber stroke rgba(245, 158, 11, 0.9)) was actually composited around the redacted secret
      const hasRedactionAmberBorder = await appPage.evaluate(
        async ({ dataUrl, box }) => {
          const img = new Image();
          img.src = dataUrl;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0);
          const scaleX = img.width / window.innerWidth;
          const scaleY = img.height / window.innerHeight;
          const rx = Math.max(0, Math.round((box.x - 10) * scaleX));
          const ry = Math.max(0, Math.round((box.y - 10) * scaleY));
          const rw = Math.min(img.width - rx, Math.round((box.width + 20) * scaleX));
          const rh = Math.min(img.height - ry, Math.round((box.height + 20) * scaleY));
          const pixels = ctx.getImageData(rx, ry, rw, rh).data;
          let amberPixels = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            // Amber stroke rgb(245, 158, 11) blended onto dark background
            if (r > 180 && g > 110 && g < 200 && b < 60) {
              amberPixels += 1;
            }
          }
          return amberPixels;
        },
        { dataUrl: `data:image/png;base64,${content[1].data!}`, box: secretBox! },
      );
      expect(hasRedactionAmberBorder).toBeGreaterThan(50);

      // 13. Call resolve_pins via MCP and verify browser overlay updates to green resolved state
      const resolveRes = await client.callTool({
        name: 'resolve_pins',
        arguments: { all: true, resolution: 'Centered CTA and bumped dark webhook button contrast' },
      });
      const resolveText = (resolveRes.content as Array<{ text?: string }>)[0]?.text || '';
      expect(resolveText).toContain('Resolved 2 pins');

      // Overlay polls bridge every 4s and updates badges to .is-resolved with checkmarks
      await expect(appPage.locator('#pin-to-prompt-root .ptp-pin.is-resolved')).toHaveCount(2, { timeout: 12_000 });
      await expect(appPage.locator('#pin-to-prompt-root .ptp-count')).toHaveText('2 resolved');

      await capture('resolved');
      // Confirm popup reflects 0 open, 2 resolved
      await popupPage.reload({ waitUntil: 'domcontentloaded' });
      await expect(popupPage.locator('#open-count')).toHaveText('0');
      await expect(popupPage.locator('#resolved-count')).toHaveText('2');
      await expect(popupPage.locator('#batch-count')).toHaveText('Batches 0 open · 1 resolved');

      // 14. Call clear_pins via MCP and confirm daemon store is empty
      const clearRes = await client.callTool({ name: 'clear_pins', arguments: {} });
      const clearText = (clearRes.content as Array<{ text?: string }>)[0]?.text || '';
      expect(clearText).toContain('Cleared 2 pins');

      const healthAfterClear = await fetch(`${daemon.baseUrl}/health`, {
        headers: { 'X-Pin-Token': daemon.token },
      });
      const healthJson = (await healthAfterClear.json()) as { openCount: number; resolvedCount: number };
      expect(healthJson.openCount).toBe(0);
      expect(healthJson.resolvedCount).toBe(0);
    } finally {
      await client.close();
    }

    // 15. Exercise standalone 1-click Copy fallback cleanly without MCP
    await appPage.bringToFront();
    await appPage.locator('#pin-to-prompt-root .ptp-clear-btn').click();
    await expect(appPage.locator('#pin-to-prompt-root .ptp-count')).toHaveText('0 pins');

    await appPage.locator('#upgrade-btn').click({ position: { x: 5, y: 5 } });
    await expect(noteInput).toBeVisible();
    await noteInput.fill('Standalone copy fallback check');
    await noteInput.press('Enter');

    const copyBtn = appPage.locator('#pin-to-prompt-root .ptp-copy-btn');
    await daemon.stop();
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();
    const recovery = appPage.locator('.ptp-toast');
    await expect(recovery).toContainText('Open or reload your coding agent');
    await expect(copyBtn).toHaveText('Copy instead');
    await expect(appPage.locator('.ptp-count')).toHaveText('1 pin');
    const rect = (await recovery.boundingBox())!;
    await appPage.screenshot({
      path: test.info().outputPath('offline.png'), animations: 'disabled',
      clip: { x: 220, y: rect.y - 20, width: 660, height: 620 - rect.y },
    });
    await expect(copyBtn).toBeEnabled();
    await copyBtn.click();
    await expect(appPage.locator('.ptp-toast')).toHaveText('Copied prompt');

    const copiedPrompt = await appPage.evaluate(() => navigator.clipboard.readText());
    expect(copiedPrompt).toContain('Standalone copy fallback check');
    expect(copiedPrompt).toContain('#upgrade-btn');
    expect(copiedPrompt).toContain('Upgrade to Pro');
    expect(copiedPrompt).toContain(sampleApp.url);

    // Resize around a long note, then drop and cancel pins at all four edges.
    await appPage.locator('.ptp-clear-btn').click();
    await appPage.setViewportSize({ width: 375, height: 420 });
    await appPage.addStyleTag({ content: '.shell { position:fixed; inset:0; background:white }' });
    const editor = appPage.locator('.ptp-popover');
    for (const [x, y] of [[4, 4], [370, 4], [370, 415], [4, 415]]) {
      await appPage.mouse.click(x, y);
      await expect(noteInput).toBeFocused();
      const before = await noteInput.evaluate(el => el.clientHeight);
      await noteInput.fill('A longer note that wraps to another line. '.repeat(16));
      await expect.poll(() => noteInput.evaluate(el => el.clientHeight)).toBeGreaterThan(before);
      await expect(editor).toBeInViewport({ ratio: 1 });
      await noteInput.press('Escape');
      await expect(appPage.locator('.ptp-pin')).toHaveCount(0);
    }

    daemon = await startBuiltDaemon({ port, storeDir, homeDir });
    // 16. Verify manual Bridge URL + Save & Test in popup rejects wrong token and reconnects with valid token
    await popupPage.bringToFront();
    await popupPage.reload({ waitUntil: 'domcontentloaded' });
    await popupPage.locator('#connection summary').click();
    await popupPage.locator('#token-input').fill('wrong-token-value');
    await popupPage.locator('#save-btn').click();
    await expect(popupPage.locator('#status-badge')).toHaveText('Invalid token');

    await popupPage.locator('#server-url').fill(daemon.baseUrl);
    await popupPage.locator('#token-input').fill(daemon.token);
    await popupPage.locator('#save-btn').click();
    await expect(popupPage.locator('#status-badge')).toHaveText('Connected');
  });
});
