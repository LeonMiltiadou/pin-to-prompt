import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { preview } from 'vite';
import { MCP_CLI_PATH, getFreePort, makeTempDir, removeDirSafe, runBuiltCli, startBuiltDaemon } from './helpers.js';

test('try the built site, install its ZIP after init and retry the same pairing link', async () => {
  const temp = makeTempDir('ptp-visitor-');
  const server = await preview({ preview: { host: '127.0.0.1', port: await getFreePort(), strictPort: true } });
  const url = server.resolvedUrls!.local[0];
  const port = await getFreePort();
  const storeDir = join(temp, 'store');
  const env = {
    HOME: temp, USERPROFILE: temp, APPDATA: temp, XDG_CONFIG_HOME: temp,
    PIN_TO_PROMPT_DIR: storeDir, PIN_TO_PROMPT_PORT: String(port),
  };
  let daemon: Awaited<ReturnType<typeof startBuiltDaemon>> | undefined;
  let init: ReturnType<typeof spawn> | undefined;
  const context = await chromium.launchPersistentContext(join(temp, 'profile'), {
    headless: false, viewport: { width: 1366, height: 900 },
    ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
  });
  try {
    await context.grantPermissions(['clipboard-write', 'clipboard-read'], { origin: url });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.goto(url);
    page.setDefaultTimeout(7500);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pin the bug');
    await page.screenshot({ path: test.info().outputPath('landing.png') });
    await page.getByRole('button', { name: 'Checkout' }).click();
    await expect(page.getByText('Check pin-to-prompt batch #1 (get_pins) and fix the pins.')).toBeVisible();
    await expect(page.locator('.pin')).toHaveText('1');
    await expect(page.locator('.payload')).toContainText('#checkout');
    await expect(page.locator('.payload')).toContainText('CheckoutButton');
    await page.mouse.move(0, 0);
    await page.locator('.demo').screenshot({ path: test.info().outputPath('demo.png') });
    await page.screenshot({ path: test.info().outputPath('pinned.png'), clip: { x: 66, y: 0, width: 1220, height: Math.ceil(await page.locator('.trust').evaluate(el => el.getBoundingClientRect().bottom)) + 8 } });
    await page.getByRole('button', { name: 'Agent view' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('**Component:** `CheckoutButton`');
    await expect.poll(() => dialog.locator('img').evaluate(img => img.naturalWidth)).toBe(540);
    await dialog.screenshot({ path: test.info().outputPath('agent-view.png') });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    const copy = page.getByRole('button', { name: 'Copy setup command' });
    await page.clock.install();
    await copy.click();
    await expect(page.getByText('Copied', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npx -y pin-to-prompt-mcp init');
    await page.clock.fastForward(1800);
    await copy.click();
    await page.clock.fastForward(1000);
    await expect(copy).toHaveText(/Copied/);
    await page.clock.fastForward(1800);
    await expect(copy).toHaveText(/Copy$/);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: test.info().outputPath('mobile.png'), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    await page.getByRole('button', { name: 'Reset' }).press('Enter');
    await expect(page.locator('.pin')).toHaveCount(0);
    const checkout = page.getByRole('button', { name: 'Checkout' });
    await expect(checkout).toBeFocused();
    await expect(checkout).toHaveCSS('outline-style', 'solid');
    await page.locator('.demo').screenshot({ path: test.info().outputPath('keyboard.png') });
    await page.keyboard.press('Enter');
    await expect(page.locator('.pin')).toHaveText('1');
    await page.getByRole('button', { name: 'Reset' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Get the Chrome extension' }).click();
    const zip = join(temp, 'download.zip');
    await (await download).saveAs(zip);
    const unpacked = join(temp, 'unpacked');
    if (process.platform === 'win32') {
      // Use Windows' built-in BSD tar so extraction doesn't depend on the runner's PowerShell modules.
      mkdirSync(unpacked);
      execFileSync(join(process.env.SystemRoot!, 'System32', 'tar.exe'), ['-xf', zip, '-C', unpacked]);
    } else {
      execFileSync('unzip', ['-q', zip, '-d', unpacked]);
    }
    const manifest = JSON.parse(readFileSync(join(unpacked, 'manifest.json'), 'utf8'));
    expect(manifest.name).toBe('Pin-to-Prompt');
    expect(errors).toEqual([]);

    init = spawn(process.execPath, [MCP_CLI_PATH, 'init', '--no-open', '--only', 'cursor', '--local'], {
      env: { ...process.env, ...env },
    });
    const exited = once(init, 'exit');
    let output = '';
    init.stdout!.on('data', chunk => { output += chunk; });
    const link = () => output.match(/http:\/\/127\.0\.0\.1:\d+\/pair#[a-f0-9]{32}/)?.[0];
    await expect.poll(() => Boolean(link())).toBe(true);
    const pair = await context.newPage();
    await pair.setViewportSize({ width: 510, height: 560 });
    await pair.goto(link()!);
    await expect(pair.getByText('Extension not detected yet')).toBeVisible({ timeout: 3500 });
    await pair.screenshot({ path: test.info().outputPath('missing.png') });
    const cdp = await context.browser()!.newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: unpacked });
    await pair.getByRole('button', { name: 'Retry pairing' }).click();
    await expect(pair.getByText('Extension paired')).toBeVisible();
    expect(await pair.evaluate(() => !location.hash)).toBe(true);
    await pair.close();
    expect((await exited)[0]).toBe(0);
    expect(output.includes('open or reload Cursor')).toBe(true);
    expect(output.includes(process.platform === 'darwin' ? 'Option+Shift+P' : 'Alt+Shift+P')).toBe(true);

    // Pin the very same button through the downloaded extension. Check the
    // example against a real MCP response, including the annotated image.
    const popup = await context.newPage();
    await popup.goto('chrome-extension://' + id + '/popup.html');
    await page.bringToFront();
    await page.setViewportSize({ width: 540, height: 330 });
    await page.addStyleTag({ content: `
      html { overflow: hidden }
      .shop { position: fixed; inset: 0; z-index: 1 }
      .cursor { display: none }
      #checkout { outline: none }
    ` });
    await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'TOGGLE_ACTIVE_TAB' }));
    const fallback = page.getByRole('button', { name: 'Copy instead' });
    await expect(fallback).toBeVisible();
    const handle = page.locator('.ptp-drag-handle');
    await handle.hover();
    await page.mouse.down();
    await page.mouse.move(20, 20, { steps: 6 });
    await page.mouse.up();
    await page.locator('#checkout').click({ position: { x: 90, y: 6 } });
    const input = page.getByRole('textbox', { name: 'Pin note' });
    await input.fill('Make the full Checkout label visible.');
    await input.press('Enter');
    await page.getByRole('button', { name: 'Send to Agent' }).click();
    await expect(page.locator('.ptp-toast')).toContainText('Open or reload');
    await fallback.click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('#checkout');
    daemon = await startBuiltDaemon({ homeDir: temp, port, storeDir });
    await expect(page.locator('.ptp-dot.is-connected')).toBeVisible();
    // Send while the copied confirmation is visible. It must not appear in the PNG.
    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(page.locator('.ptp-toast')).toBeVisible();
    const toast = (await page.locator('.ptp-toast').boundingBox())!;
    await page.getByRole('button', { name: 'Send to Agent' }).click();
    await expect(page.locator('.ptp-toast')).toContainText('Check pin-to-prompt batch #1 (get_pins) and fix the pins.');
    const status = await runBuiltCli(['status'], env);
    expect(status.stdout).toContain('Open batches: 1');
    const client = new Client({ name: 'first-run', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(daemon.baseUrl + '/mcp'), {
      requestInit: { headers: { Authorization: 'Bearer ' + daemon.token } },
    }));
    try {
      const result = await client.callTool({ name: 'get_pins', arguments: { batchId: '#1', includeScreenshot: true } });
      const [report, image] = result.content as [{ text: string }, { mimeType: string; data: string }];
      expect(report.text).toContain('#checkout');
      expect(report.text).toContain('CheckoutButton');
      expect(report.text).toContain('Make the full Checkout label visible.');
      expect(image.mimeType).toBe('image/png');
      const covered = await page.evaluate(async ({ data, toast }) => {
        const png = new Image();
        png.src = 'data:image/png;base64,' + data;
        await png.decode();
        const canvas = new OffscreenCanvas(png.width, png.height).getContext('2d')!;
        canvas.drawImage(png, 0, 0);
        const { data: pixels } = canvas.getImageData(toast.x, toast.y, toast.width, toast.height);
        return pixels.some((v, i) => i % 4 === 0 && v === 28 && pixels[i + 1] === 28 && pixels[i + 2] === 33);
      }, { data: image.data, toast });
      expect(covered).toBe(false);
      writeFileSync(test.info().outputPath('checkout.png'), Buffer.from(image.data, 'base64'));
      writeFileSync(test.info().outputPath('report.txt'), report.text);
    } finally {
      await client.close();
    }
    await daemon.stop();
    const offline = await runBuiltCli(['status'], env);
    expect(offline.stdout).toContain('Bridge: not running');
    expect(offline.stdout).toContain('Pairing token initialized: yes');
    expect(offline.stdout).toContain('Configured agents: Cursor');
    expect(offline.stdout).toContain('Open batches: 1');
  } finally {
    await context.close();
    if (init?.exitCode === null) init.kill('SIGTERM');
    await daemon?.stop();
    server.httpServer.close();
    removeDirSafe(temp);
  }
});
