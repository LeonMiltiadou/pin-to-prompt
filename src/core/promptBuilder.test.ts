import { describe, expect, it } from 'vitest';
import { buildPrompt } from './promptBuilder';
import { AnnotationItem } from '../types/annotations';

const mockItems: AnnotationItem[] = [
  {
    id: '1',
    kind: 'pin',
    x: 0.2,
    y: 0.2,
    note: 'Center CTA vertically',
    tags: ['Fix alignment'],
  },
  {
    id: '2',
    kind: 'box',
    x: 0.4,
    y: 0.4,
    width: 0.2,
    height: 0.2,
    numbered: true,
    note: '',
    tags: ['Spacing', 'Bug'],
  },
  {
    id: '3',
    kind: 'pin',
    x: 0.7,
    y: 0.8,
    note: '   ',
    tags: [],
  },
  {
    id: 'r1',
    kind: 'redact',
    x: 0.1,
    y: 0.1,
    width: 0.1,
    height: 0.1,
    style: 'solid',
  },
];

describe('buildPrompt across all 3 formats', () => {
  it('generates Claude Code / Cursor format with context, tags, box hint, and empty-note fallback', () => {
    const out = buildPrompt({
      items: mockItems,
      format: 'claude-code',
      context: '/settings/billing — keep Tailwind tokens',
    });

    expect(out).toContain('Context: /settings/billing — keep Tailwind tokens');
    expect(out).toContain('[Pin 1] [Fix alignment] Center CTA vertically');
    expect(out).toContain('[Pin 2] [Spacing, Bug] (highlighted area)');
    expect(out).toContain(
      '[Pin 3] Inspect and fix the visual issue marked here.',
    );
    expect(out).toContain('minimal, targeted fixes');
    // Redaction should not appear as a pin
    expect(out).not.toContain('[Pin 4]');
  });

  it('generates ChatGPT / Claude Chat format cleanly', () => {
    const out = buildPrompt({
      items: mockItems,
      format: 'chat',
      context: 'Mobile checkout modal',
    });

    expect(out).toContain('Context: Mobile checkout modal');
    expect(out).toContain('1. [Fix alignment] Center CTA vertically');
    expect(out).toContain('2. [Spacing, Bug] (highlighted area)');
    expect(out).toContain('3. Inspect and fix the visual issue marked here.');
  });

  it('generates GitHub / Linear Issue Markdown checklist format', () => {
    const out = buildPrompt({
      items: mockItems,
      format: 'github-issue',
      context: 'PR #142',
    });

    expect(out).toContain('## UI Review Feedback');
    expect(out).toContain('**Context:** PR #142');
    expect(out).toContain('- [ ] **Pin 1:** [Fix alignment] Center CTA vertically');
    expect(out).toContain('- [ ] **Pin 2:** [Spacing, Bug] (highlighted area)');
    expect(out).toContain(
      '- [ ] **Pin 3:** Inspect and fix the visual issue marked here.',
    );
  });

  it('handles empty pin lists gracefully in all formats', () => {
    const claudeEmpty = buildPrompt({
      items: [],
      format: 'claude-code',
      context: 'Dashboard',
    });
    expect(claudeEmpty).toContain('Drop numbered pins');
    expect(claudeEmpty).toContain('Context: Dashboard');

    const ghEmpty = buildPrompt({
      items: [],
      format: 'github-issue',
      context: 'Dashboard',
    });
    expect(ghEmpty).toContain('## UI Feedback');
    expect(ghEmpty).toContain('**Context:** Dashboard');
    expect(ghEmpty).toContain('- [ ]');
  });
});
