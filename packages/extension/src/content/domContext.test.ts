import { describe, expect, it } from 'vitest';
import {
  buildUniqueSelector,
  extractElementContext,
  formatElementPill,
  formatStandalonePrompt,
  redactSecretsInText,
  sanitizeOuterHtml,
} from './domContext';

describe('DOM selector and context extraction', () => {
  it('prefers unique id, then data-testid, then unambiguous nth-of-type path', () => {
    document.body.innerHTML = `
      <main id="app">
        <section class="cards">
          <div class="card"><button class="cta">First</button></div>
          <div class="card"><button class="cta">Second</button></div>
        </section>
        <button id="save-btn" class="primary">Save</button>
        <button data-testid="cancel-action">Cancel</button>
      </main>
    `;

    const saveBtn = document.getElementById('save-btn')!;
    expect(buildUniqueSelector(saveBtn, document)).toBe('#save-btn');

    const cancelBtn = document.querySelector('[data-testid="cancel-action"]')!;
    expect(buildUniqueSelector(cancelBtn, document)).toBe('button[data-testid="cancel-action"]');

    const secondCta = document.querySelectorAll('button.cta')[1]!;
    const selector = buildUniqueSelector(secondCta, document);
    expect(document.querySelectorAll(selector)).toHaveLength(1);
    expect(document.querySelector(selector)).toBe(secondCta);
  });

  it('sanitizes outerHTML by stripping scripts, inline handlers, password values, data URLs, and secrets', () => {
    document.body.innerHTML = `
      <div id="box" data-ptp-inspect="1" onclick="alert(1)">
        <script>console.log('bad')</script>
        <img src="data:image/png;base64,${'A'.repeat(120)}" />
        <input type="password" value="supersecret123" />
        <span>Token: sk-proj1234567890abcdef</span>
      </div>
    `;

    const box = document.getElementById('box')!;
    const cleaned = sanitizeOuterHtml(box);
    expect(cleaned).not.toContain('<script>');
    expect(cleaned).not.toContain('onclick');
    expect(cleaned).not.toContain('data-ptp-inspect');
    expect(cleaned).not.toContain('supersecret123');
    expect(cleaned).not.toContain('sk-proj1234567890abcdef');
    expect(cleaned).toContain('data:[omitted]');
    expect(cleaned).toContain('[REDACTED]');
  });

  it('extracts element context, component hints, and formats a clean universal standalone prompt', () => {
    document.body.innerHTML = `
      <header class="hero">
        <button id="deploy-btn" class="btn accent">Deploy now</button>
      </header>
    `;
    const btn = document.getElementById('deploy-btn')!;
    btn.style.color = 'rgb(255, 255, 255)';
    btn.style.fontSize = '15px';

    const ctx = extractElementContext(btn, {
      componentName: 'DeployBar',
      debugSource: { fileName: 'src/DeployBar.tsx', lineNumber: 28 },
    });

    expect(ctx.selector).toBe('#deploy-btn');
    expect(ctx.componentName).toBe('DeployBar');
    expect(ctx.debugSource?.fileName).toBe('src/DeployBar.tsx');
    expect(ctx.text).toBe('Deploy now');
    expect(formatElementPill(btn, 'DeployBar')).toBe('DeployBar · button#deploy-btn');

    const prompt = formatStandalonePrompt({
      url: 'http://localhost:5173/settings',
      title: 'Settings',
      viewport: { width: 1280, height: 800, dpr: 2 },
      consoleErrors: [
        { type: 'error', message: 'Failed to fetch /api/billing', timestamp: '2026-12-11T12:00:00.000Z' },
      ],
      pins: [
        {
          number: 1,
          note: 'Make this button full width on narrow screens',
          element: ctx,
        },
      ],
    });

    expect(prompt).toContain('# UI Feedback Pins');
    expect(prompt).toContain('http://localhost:5173/settings');
    expect(prompt).toContain('Failed to fetch /api/billing');
    expect(prompt).toContain('1. **Make this button full width on narrow screens**');
    expect(prompt).toContain('`DeployBar` (src/DeployBar.tsx:28)');
    expect(prompt).toContain('`#deploy-btn`');
  });

  it('redacts secret-shaped tokens in visible text', () => {
    expect(redactSecretsInText('Use Bearer eyJhbGciOiJIUzI1NiJ9.payload12345.sig1234567890')).toContain('[REDACTED]');
    expect(redactSecretsInText('ghp_abcdefghijklmnopqrstuvwxyz123456')).toBe('[REDACTED]');
  });
});
