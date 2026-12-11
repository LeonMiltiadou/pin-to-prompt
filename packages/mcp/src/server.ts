import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { SERVER_VERSION } from './config.js';
import type { PinStore } from './store.js';
import type { PinRecord } from './types.js';

export function formatPinsForAgent(pins: PinRecord[]): string {
  if (pins.length === 0) {
    return 'No matching pins found. Use the Pin-to-Prompt Chrome extension to drop pins on a page and click "Send to Agent".';
  }

  // Group pins by page URL so multi-page batches stay easy to scan
  const byUrl = new Map<string, PinRecord[]>();
  for (const pin of pins) {
    const list = byUrl.get(pin.url) ?? [];
    list.push(pin);
    byUrl.set(pin.url, list);
  }

  const sections: string[] = [];
  sections.push(`Found ${pins.length} pin${pins.length === 1 ? '' : 's'}.`);

  for (const [url, pagePins] of byUrl.entries()) {
    const sample = pagePins[0];
    const headerLines: string[] = [
      `## Page: ${sample.title ? `${sample.title} (${url})` : url}`,
      `Viewport: ${sample.viewport.width}x${sample.viewport.height} @ ${sample.viewport.dpr}x DPR`,
    ];

    // Deduplicate console errors across pins from the same page
    const seenErrors = new Set<string>();
    const uniqueErrors: string[] = [];
    for (const pin of pagePins) {
      for (const err of pin.consoleErrors || []) {
        const key = `${err.type}:${err.message}`;
        if (!seenErrors.has(key)) {
          seenErrors.add(key);
          uniqueErrors.push(`[${err.type}] ${err.message}`);
        }
      }
    }
    if (uniqueErrors.length > 0) {
      headerLines.push('Console errors:');
      for (const errLine of uniqueErrors.slice(0, 10)) {
        headerLines.push(`- ${errLine}`);
      }
    }

    sections.push(headerLines.join('\n'));

    const sorted = [...pagePins].sort((a, b) => a.number - b.number || a.createdAt.localeCompare(b.createdAt));
    for (const pin of sorted) {
      const el = pin.element;
      const lines: string[] = [];
      const statusSuffix = pin.status === 'resolved' ? ` [RESOLVED${pin.resolution ? `: ${pin.resolution}` : ''}]` : '';
      lines.push(`### Pin #${pin.number} (${pin.id})${statusSuffix}`);
      lines.push(`- **Note:** ${pin.note || '(no note provided)'}`);
      lines.push(`- **Selector:** \`${el.selector}\``);

      if (el.componentName) {
        const sourceLoc = el.debugSource?.fileName
          ? ` (${el.debugSource.fileName}${el.debugSource.lineNumber ? `:${el.debugSource.lineNumber}` : ''})`
          : '';
        lines.push(`- **Component:** \`${el.componentName}\`${sourceLoc}`);
      }

      const classList = el.classes.length > 0 ? `.${el.classes.join('.')}` : '';
      lines.push(`- **Element:** \`<${el.tag}${el.id ? `#${el.id}` : ''}${classList}>\``);
      lines.push(
        `- **Bounding box:** x=${Math.round(el.boundingBox.x)}, y=${Math.round(el.boundingBox.y)}, w=${Math.round(el.boundingBox.width)}, h=${Math.round(el.boundingBox.height)}`,
      );

      if (el.text) {
        lines.push(`- **Text:** ${JSON.stringify(el.text)}`);
      }

      const styleEntries = Object.entries(el.computedStyles || {}).filter(([, val]) => Boolean(val));
      if (styleEntries.length > 0) {
        const styleStr = styleEntries.map(([k, v]) => `${k}: ${v}`).join('; ');
        lines.push(`- **Computed styles:** ${styleStr}`);
      }

      if (el.outerHtml) {
        lines.push(`- **HTML snippet:**\n\`\`\`html\n${el.outerHtml}\n\`\`\``);
      }

      sections.push(lines.join('\n'));
    }
  }

  sections.push(
    'When you finish fixing pins, call `resolve_pins` with the fixed `pinIds` (or `all: true`) and a short `resolution` note so the browser extension shows them as resolved.',
  );

  return sections.join('\n\n');
}

export function createToolHandlers(store: PinStore) {
  return {
    getPins(args: { status?: 'open' | 'resolved' | 'all'; url?: string; includeScreenshot?: boolean }): CallToolResult {
      const status = args.status ?? 'open';
      const includeScreenshot = args.includeScreenshot ?? true;
      const { pins, captures } = store.getPins({ status, url: args.url });

      const content: CallToolResult['content'] = [
        {
          type: 'text',
          text: formatPinsForAgent(pins),
        },
      ];

      if (includeScreenshot && captures.length > 0) {
        // Attach up to 3 most recent annotated captures matching these pins
        for (const capture of captures.slice(0, 3)) {
          const base64 = store.readCaptureBase64(capture);
          if (base64) {
            content.push({
              type: 'image',
              data: base64,
              mimeType: capture.mimeType,
            });
          }
        }
      }

      return { content };
    },

    resolvePins(args: { pinIds?: string[]; all?: boolean; resolution?: string }): CallToolResult {
      if (!args.all && (!args.pinIds || args.pinIds.length === 0)) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: 'Provide `pinIds` (array of pin IDs) or set `all: true`.',
            },
          ],
        };
      }

      const result = store.resolvePins({
        pinIds: args.pinIds,
        all: args.all,
        resolution: args.resolution,
      });

      const summary =
        result.resolvedIds.length === 0
          ? `No open pins matched. Remaining open pins: ${result.remainingOpen}.`
          : `Resolved ${result.resolvedIds.length} pin${result.resolvedIds.length === 1 ? '' : 's'} (${result.resolvedIds.join(', ')}). Remaining open pins: ${result.remainingOpen}.`;

      return {
        content: [{ type: 'text', text: summary }],
      };
    },

    clearPins(): CallToolResult {
      const result = store.clearPins();
      return {
        content: [
          {
            type: 'text',
            text: `Cleared ${result.clearedPins} pin${result.clearedPins === 1 ? '' : 's'} and ${result.clearedCaptures} screenshot capture${result.clearedCaptures === 1 ? '' : 's'}.`,
          },
        ],
      };
    },
  };
}

export function createPinMcpServer(store: PinStore): McpServer {
  const server = new McpServer({
    name: 'pin-to-prompt',
    version: SERVER_VERSION,
  });

  const handlers = createToolHandlers(store);

  server.registerTool(
    'get_pins',
    {
      title: 'Get Pin-to-Prompt UI pins',
      description:
        'Retrieve UI feedback pins dropped with the Pin-to-Prompt Chrome extension, including DOM selectors, React/Vue/Svelte component hints, computed styles, console errors, and the annotated page screenshot.',
      inputSchema: {
        status: z.enum(['open', 'resolved', 'all']).optional().describe('Filter pins by status (default: "open")'),
        url: z.string().optional().describe('Optional page URL substring filter'),
        includeScreenshot: z
          .boolean()
          .optional()
          .describe('Include the annotated PNG screenshot as an image block (default: true)'),
      },
    },
    async (args) => handlers.getPins(args),
  );

  server.registerTool(
    'resolve_pins',
    {
      title: 'Resolve UI pins',
      description:
        'Mark specific pins (or all open pins) as resolved after fixing them, with a short resolution note reflected in the Chrome extension.',
      inputSchema: {
        pinIds: z.array(z.string()).optional().describe('Specific pin IDs to mark resolved'),
        all: z.boolean().optional().describe('Mark all open pins as resolved'),
        resolution: z.string().optional().describe('Short summary of what was fixed'),
      },
    },
    async (args) => handlers.resolvePins(args),
  );

  server.registerTool(
    'clear_pins',
    {
      title: 'Clear stored pins',
      description: 'Remove all stored pins and cached screenshot captures from the local Pin-to-Prompt store.',
    },
    async () => handlers.clearPins(),
  );

  return server;
}
