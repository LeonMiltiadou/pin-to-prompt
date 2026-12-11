import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startBridge, type BridgeHandle } from './bridge.js';
import { loadOrCreateConfig } from './config.js';
import { configureAgents, formatInitSummary, parseOnlyAgents, upsertCodexTomlText } from './init.js';
import { PinStore } from './store.js';

const tempDirs: string[] = [];
const activeBridges: BridgeHandle[] = [];

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptp-init-home-'));
  tempDirs.push(dir);
  return dir;
}

function writeJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

afterEach(async () => {
  while (activeBridges.length > 0) {
    const b = activeBridges.pop();
    if (b) await b.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('universal init agent installer', () => {
  it('auto-detects and configures all supported agents idempotently while preserving existing settings', () => {
    const home = makeTempHome();

    // Seed pre-existing configs with unrelated settings across all supported agents
    writeJson(path.join(home, '.claude.json'), {
      theme: 'dark',
      mcpServers: {
        otherServer: { type: 'stdio', command: 'node', args: ['other.js'] },
      },
    });

    const codexPath = path.join(home, '.codex', 'config.toml');
    fs.mkdirSync(path.dirname(codexPath), { recursive: true });
    fs.writeFileSync(
      codexPath,
      [
        '# User Codex config',
        'model = "gpt-5.4"',
        '',
        '[mcp_servers.existing_tool]',
        'command = "npx"',
        'args = ["-y", "existing-tool"]',
        '',
      ].join('\n'),
      'utf8',
    );

    writeJson(path.join(home, '.gemini', 'settings.json'), {
      selectedAuthType: 'oauth',
      mcpServers: { keepMe: { command: 'echo', args: ['ok'] } },
    });
    writeJson(path.join(home, '.gemini', 'antigravity', 'mcp_config.json'), {
      mcpServers: { existingAg: { command: 'ag', args: [] } },
    });
    writeJson(path.join(home, '.cursor', 'mcp.json'), {
      mcpServers: { cursorTool: { command: 'cursor-mcp', args: [] } },
    });
    writeJson(path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), {
      mcpServers: { wsTool: { command: 'ws-mcp', args: [] } },
    });
    writeJson(path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'), {
      globalShortcut: 'Ctrl+Space',
      mcpServers: { desktopTool: { command: 'desktop-mcp', args: [] } },
    });
    writeJson(path.join(home, '.pi', 'agent', 'mcp.json'), {
      mcpServers: { piTool: { command: 'pi-mcp', args: [] } },
    });

    const firstRun = configureAgents({
      homeDir: home,
      platform: 'darwin',
      env: {},
      commandExists: () => false,
    });

    expect(firstRun).toHaveLength(8);
    expect(firstRun.every((r) => r.status === 'configured')).toBe(true);

    // Verify existing entries were preserved and pin-to-prompt was added cleanly
    const claudeJson = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8'));
    expect(claudeJson.theme).toBe('dark');
    expect(claudeJson.mcpServers.otherServer).toEqual({ type: 'stdio', command: 'node', args: ['other.js'] });
    expect(claudeJson.mcpServers['pin-to-prompt']).toEqual({
      type: 'stdio',
      command: 'npx',
      args: ['-y', 'pin-to-prompt-mcp'],
    });

    const codexToml = fs.readFileSync(codexPath, 'utf8');
    expect(codexToml).toContain('# User Codex config');
    expect(codexToml).toContain('model = "gpt-5.4"');
    expect(codexToml).toContain('[mcp_servers.existing_tool]');
    expect(codexToml).toContain('[mcp_servers.pin-to-prompt]\ncommand = "npx"\nargs = ["-y", "pin-to-prompt-mcp"]');

    const geminiJson = JSON.parse(fs.readFileSync(path.join(home, '.gemini', 'settings.json'), 'utf8'));
    expect(geminiJson.selectedAuthType).toBe('oauth');
    expect(geminiJson.mcpServers.keepMe).toEqual({ command: 'echo', args: ['ok'] });
    expect(geminiJson.mcpServers['pin-to-prompt']).toEqual({
      command: 'npx',
      args: ['-y', 'pin-to-prompt-mcp'],
    });

    const agJson = JSON.parse(fs.readFileSync(path.join(home, '.gemini', 'antigravity', 'mcp_config.json'), 'utf8'));
    expect(agJson.mcpServers.existingAg).toBeTruthy();
    expect(agJson.mcpServers['pin-to-prompt']).toEqual({ command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });

    const cursorJson = JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8'));
    expect(cursorJson.mcpServers.cursorTool).toBeTruthy();
    expect(cursorJson.mcpServers['pin-to-prompt']).toEqual({ command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });

    const windsurfJson = JSON.parse(
      fs.readFileSync(path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), 'utf8'),
    );
    expect(windsurfJson.mcpServers.wsTool).toBeTruthy();
    expect(windsurfJson.mcpServers['pin-to-prompt']).toEqual({ command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });

    const desktopJson = JSON.parse(
      fs.readFileSync(path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'), 'utf8'),
    );
    expect(desktopJson.globalShortcut).toBe('Ctrl+Space');
    expect(desktopJson.mcpServers.desktopTool).toBeTruthy();
    expect(desktopJson.mcpServers['pin-to-prompt']).toEqual({ command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });

    const piJson = JSON.parse(fs.readFileSync(path.join(home, '.pi', 'agent', 'mcp.json'), 'utf8'));
    expect(piJson.mcpServers.piTool).toBeTruthy();
    expect(piJson.mcpServers['pin-to-prompt']).toEqual({ command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });

    // Second run is strictly idempotent
    const secondRun = configureAgents({
      homeDir: home,
      platform: 'darwin',
      env: {},
      commandExists: () => false,
    });
    expect(secondRun.every((r) => r.status === 'already-configured')).toBe(true);
    expect(fs.readFileSync(codexPath, 'utf8')).toBe(codexToml);
  });

  it('supports Linux XDG and Windows APPDATA Claude Desktop paths', () => {
    const linuxHome = makeTempHome();
    const xdgDir = path.join(linuxHome, 'custom-xdg');
    fs.mkdirSync(path.join(xdgDir, 'Claude'), { recursive: true });

    const linuxRes = configureAgents({
      homeDir: linuxHome,
      platform: 'linux',
      env: { XDG_CONFIG_HOME: xdgDir },
      commandExists: () => false,
    });
    const linuxDesktop = linuxRes.find((r) => r.agent === 'claude-desktop');
    expect(linuxDesktop?.status).toBe('configured');
    expect(linuxDesktop?.configPath).toBe(path.join(xdgDir, 'Claude', 'claude_desktop_config.json'));

    const winHome = makeTempHome();
    const appDataDir = path.join(winHome, 'AppData', 'Roaming');
    fs.mkdirSync(path.join(appDataDir, 'Claude'), { recursive: true });

    const winRes = configureAgents({
      homeDir: winHome,
      platform: 'win32',
      env: { APPDATA: appDataDir },
      commandExists: () => false,
    });
    const winDesktop = winRes.find((r) => r.agent === 'claude-desktop');
    expect(winDesktop?.status).toBe('configured');
    expect(winDesktop?.configPath).toBe(path.join(appDataDir, 'Claude', 'claude_desktop_config.json'));
  });

  it('respects --dry-run, --only, and --local without writing files on dry-run', () => {
    const home = makeTempHome();
    const localCli = '/opt/dev/pin-to-prompt/packages/mcp/dist/cli.js';

    const dryResults = configureAgents({
      homeDir: home,
      platform: 'linux',
      env: {},
      dryRun: true,
      local: true,
      cliPath: localCli,
      only: ['codex,pi'],
      commandExists: () => false,
    });

    expect(dryResults.map((r) => `${r.agent}:${r.status}`)).toEqual([
      'codex:would-configure',
      'pi:would-configure',
    ]);
    expect(fs.existsSync(path.join(home, '.codex', 'config.toml'))).toBe(false);
    expect(fs.existsSync(path.join(home, '.pi', 'agent', 'mcp.json'))).toBe(false);

    const summary = formatInitSummary(dryResults, { dryRun: true, local: true });
    expect(summary).toContain('dry run');
    expect(summary).toContain('Codex CLI');
    expect(summary).toContain('Pi');

    // Now run for real with --local
    const realResults = configureAgents({
      homeDir: home,
      platform: 'linux',
      env: {},
      local: true,
      cliPath: localCli,
      only: ['codex,pi'],
      commandExists: () => false,
    });
    expect(realResults.map((r) => `${r.agent}:${r.status}`)).toEqual(['codex:configured', 'pi:configured']);

    const codexToml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8');
    expect(codexToml).toContain(`command = "node"\nargs = ["${localCli}"]`);

    const piJson = JSON.parse(fs.readFileSync(path.join(home, '.pi', 'agent', 'mcp.json'), 'utf8'));
    expect(piJson.mcpServers['pin-to-prompt']).toEqual({
      command: 'node',
      args: [localCli],
    });
  });

  it('replaces an existing Codex section in-place without disturbing neighbors', () => {
    const before = [
      '[profiles.fast]',
      'model = "o4-mini"',
      '',
      '[mcp_servers.pin-to-prompt]',
      'command = "node"',
      'args = ["/old/path/cli.js"]',
      '',
      '[mcp_servers.other]',
      'command = "other"',
      '',
    ].join('\n');

    const updated = upsertCodexTomlText(before, { command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });
    expect(updated.changed).toBe(true);
    expect(updated.text).toBe(
      [
        '[profiles.fast]',
        'model = "o4-mini"',
        '',
        '[mcp_servers.pin-to-prompt]',
        'command = "npx"',
        'args = ["-y", "pin-to-prompt-mcp"]',
        '',
        '[mcp_servers.other]',
        'command = "other"',
        '',
      ].join('\n'),
    );

    const again = upsertCodexTomlText(updated.text, { command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] });
    expect(again.changed).toBe(false);
  });

  it('rejects unknown agents in --only and preserves malformed JSON without clobbering', () => {
    expect(() => parseOnlyAgents(['unknown-agent'])).toThrow(/Unknown agent/);

    const home = makeTempHome();
    const badPath = path.join(home, '.cursor', 'mcp.json');
    fs.mkdirSync(path.dirname(badPath), { recursive: true });
    fs.writeFileSync(badPath, '{ broken json', 'utf8');

    const results = configureAgents({
      homeDir: home,
      platform: 'linux',
      env: {},
      only: ['cursor'],
      commandExists: () => false,
    });
    expect(results[0]?.status).toBe('error');
    expect(fs.readFileSync(badPath, 'utf8')).toBe('{ broken json');
  });

  it('CLI `init --no-open` reuses a running bridge and prints a working single-use /pair#<nonce> URL', async () => {
    const home = makeTempHome();
    const storeDir = path.join(home, '.pin-to-prompt');
    const { config } = loadOrCreateConfig(storeDir);
    const store = new PinStore(storeDir);
    const bridge = await startBridge({ store, token: config.token, port: 0 });
    activeBridges.push(bridge);

    const cliPath = path.resolve(import.meta.dirname, '../dist/cli.js');
    const output = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(
        process.execPath,
        [cliPath, 'init', '--no-open', '--only', 'cursor', '--port', String(bridge.port)],
        {
          env: {
            ...process.env,
            HOME: home,
            USERPROFILE: home,
            PIN_TO_PROMPT_DIR: storeDir,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d: Buffer) => {
        stdout += d.toString('utf8');
      });
      child.stderr.on('data', (d: Buffer) => {
        stderr += d.toString('utf8');
      });
      child.once('exit', (code) => resolve({ code, stdout, stderr }));
    });

    expect(output.code).toBe(0);
    expect(output.stdout).toContain('Reusing running bridge');
    const match = new RegExp(`http://127\\.0\\.0\\.1:${bridge.port}/pair#([a-f0-9]{32})`).exec(output.stdout);
    expect(match).toBeTruthy();

    // Verify the printed nonce actually redeems on the running bridge
    const redeemRes = await fetch(`http://127.0.0.1:${bridge.port}/pair/redeem`, {
      method: 'POST',
      headers: {
        Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ nonce: match![1] }),
    });
    expect(redeemRes.status).toBe(200);
    const redeemed = (await redeemRes.json()) as { ok: boolean; token: string };
    expect(redeemed.ok).toBe(true);
    expect(redeemed.token).toBe(config.token);

    // Cursor config was created inside temp HOME and propagated custom --port
    const cursorConfig = JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8'));
    expect(cursorConfig.mcpServers['pin-to-prompt']).toEqual({
      command: 'npx',
      args: ['-y', 'pin-to-prompt-mcp', '--port', String(bridge.port)],
    });
  });

  it('preserves 0600 permissions, user JSON env/remote transports, and equivalent Codex TOML headers + extra keys', () => {
    const home = makeTempHome();
    const cursorPath = path.join(home, '.cursor', 'mcp.json');
    writeJson(cursorPath, {
      mcpServers: {
        'pin-to-prompt': {
          command: 'npx',
          args: ['-y', 'pin-to-prompt-mcp'],
          env: { PIN_TO_PROMPT_DIR: '/custom/dir' },
        },
      },
    });
    fs.chmodSync(cursorPath, 0o600);

    const windsurfPath = path.join(home, '.codeium', 'windsurf', 'mcp_config.json');
    writeJson(windsurfPath, {
      mcpServers: {
        'pin-to-prompt': {
          type: 'http',
          url: 'https://remote.example:8448/mcp',
        },
      },
    });

    const codexPath = path.join(home, '.codex', 'config.toml');
    fs.mkdirSync(path.dirname(codexPath), { recursive: true });
    fs.writeFileSync(
      codexPath,
      [
        '[mcp_servers . "pin-to-prompt"]',
        'command = "npx"',
        'args = ["-y", "pin-to-prompt-mcp"]',
        'startup_timeout_sec = 30',
        '',
      ].join('\n'),
      { encoding: 'utf8', mode: 0o600 },
    );

    // Re-running with default npx should preserve Codex extra key and report already-configured
    const sameRun = configureAgents({
      homeDir: home,
      platform: 'linux',
      env: {},
      only: ['codex', 'windsurf'],
      commandExists: () => false,
    });
    expect(sameRun.every((r) => r.status === 'already-configured')).toBe(true);
    expect(fs.readFileSync(codexPath, 'utf8')).toContain('startup_timeout_sec = 30');

    // Switching to --local should preserve Cursor `env`, preserve 0600 mode, update Codex in-place without duplicating table, and leave Windsurf HTTP entry alone
    const localCli = '/opt/dev/pin-to-prompt/packages/mcp/dist/cli.js';
    const localRun = configureAgents({
      homeDir: home,
      platform: 'linux',
      env: {},
      local: true,
      cliPath: localCli,
      only: ['cursor', 'codex', 'windsurf'],
      commandExists: () => false,
    });
    expect(localRun.find((r) => r.agent === 'cursor')?.status).toBe('configured');
    expect(localRun.find((r) => r.agent === 'codex')?.status).toBe('configured');
    expect(localRun.find((r) => r.agent === 'windsurf')?.status).toBe('already-configured');

    expect(fs.statSync(cursorPath).mode & 0o777).toBe(0o600);
    expect(fs.statSync(codexPath).mode & 0o777).toBe(0o600);

    const updatedCursor = JSON.parse(fs.readFileSync(cursorPath, 'utf8'));
    expect(updatedCursor.mcpServers['pin-to-prompt']).toEqual({
      command: 'node',
      args: [localCli],
      env: { PIN_TO_PROMPT_DIR: '/custom/dir' },
    });

    const updatedWindsurf = JSON.parse(fs.readFileSync(windsurfPath, 'utf8'));
    expect(updatedWindsurf.mcpServers['pin-to-prompt']).toEqual({
      type: 'http',
      url: 'https://remote.example:8448/mcp',
    });

    const updatedCodex = fs.readFileSync(codexPath, 'utf8');
    expect((updatedCodex.match(/pin-to-prompt/g) || []).length).toBe(2); // header + cliPath
    expect(updatedCodex).toContain('[mcp_servers . "pin-to-prompt"]');
    expect(updatedCodex).toContain(`command = "node"\nargs = ["${localCli}"]`);
    expect(updatedCodex).toContain('startup_timeout_sec = 30');

    // Remote URL Codex table is never clobbered
    const remoteCodex = upsertCodexTomlText(
      '[mcp_servers.pin-to-prompt]\nurl = "https://remote.example:8448/mcp"\n',
      { command: 'npx', args: ['-y', 'pin-to-prompt-mcp'] },
    );
    expect(remoteCodex.changed).toBe(false);
  });
});
