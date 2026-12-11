#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { startBridge } from './bridge.js';
import { BRIDGE_HOST, loadOrCreateConfig, resolvePort } from './config.js';
import { createPinMcpServer } from './server.js';
import { PinStore } from './store.js';

function printHelp(): void {
  process.stdout.write(
    [
      'pin-to-prompt-mcp - Local MCP server + localhost bridge for the Pin-to-Prompt Chrome extension',
      '',
      'Usage:',
      '  pin-to-prompt-mcp                Start the stdio MCP server and localhost bridge',
      '  pin-to-prompt-mcp --setup        Print pairing token and copy-paste MCP config snippets',
      '  pin-to-prompt-mcp --print-token  Print only the local pairing token',
      '  pin-to-prompt-mcp --help         Show this help message',
      '',
      'Environment variables:',
      '  PIN_TO_PROMPT_PORT   Localhost bridge port (default: 47832)',
      '  PIN_TO_PROMPT_DIR    Store directory (default: ~/.pin-to-prompt)',
      '',
    ].join('\n'),
  );
}

function printSetup(token: string, port: number, configPath: string): void {
  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        'pin-to-prompt': {
          command: 'npx',
          args: ['-y', 'pin-to-prompt-mcp'],
        },
      },
    },
    null,
    2,
  );

  process.stdout.write(
    [
      'Pin-to-Prompt MCP Setup',
      '=======================',
      '',
      `Bridge URL:     http://${BRIDGE_HOST}:${port}`,
      `Pairing token:  ${token}`,
      `Config file:    ${configPath} (0600)`,
      '',
      '1. Claude Code:',
      '   claude mcp add pin-to-prompt -- npx -y pin-to-prompt-mcp',
      '',
      '2. Cursor / Windsurf / Claude Desktop (mcp.json):',
      mcpJson,
      '',
      '3. Codex CLI (~/.codex/config.toml):',
      '   [mcp_servers.pin-to-prompt]',
      '   command = "npx"',
      '   args = ["-y", "pin-to-prompt-mcp"]',
      '',
      '4. Chrome extension popup:',
      `   Paste the pairing token above into the Pin-to-Prompt popup and click Save.`,
      '',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  const { config, paths } = loadOrCreateConfig();
  const port = resolvePort();

  if (args.includes('--print-token')) {
    process.stdout.write(`${config.token}\n`);
    return;
  }

  if (args.includes('--setup')) {
    printSetup(config.token, port, paths.configPath);
    return;
  }

  const store = new PinStore(paths.baseDir);
  const bridge = await startBridge({
    store,
    token: config.token,
    port,
  });

  if (bridge.mode === 'owner') {
    process.stderr.write(`[pin-to-prompt-mcp] Bridge listening on http://${bridge.host}:${bridge.port}\n`);
  } else if (bridge.mode === 'shared') {
    process.stderr.write(
      `[pin-to-prompt-mcp] Sharing existing bridge on http://${bridge.host}:${bridge.port} via ${paths.baseDir}\n`,
    );
  } else {
    process.stderr.write(
      `[pin-to-prompt-mcp] Warning: port ${bridge.port} is in use by another process. Set PIN_TO_PROMPT_PORT to choose another port. MCP tools will still read/write ${paths.baseDir}.\n`,
    );
  }

  const mcpServer = createPinMcpServer(store);
  const transport = new StdioServerTransport();
  await mcpServer.connect(transport);

  const shutdown = async () => {
    try {
      await mcpServer.close();
    } catch {
      // ignore
    }
    try {
      await bridge.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err) => {
  process.stderr.write(`[pin-to-prompt-mcp] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
