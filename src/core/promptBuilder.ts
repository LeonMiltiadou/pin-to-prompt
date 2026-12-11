import {
  AnnotationItem,
  NumberedAnnotation,
  PromptFormat,
} from '../types/annotations';
import { getNumberedAnnotations } from './annotations';

export interface BuildPromptOptions {
  items: readonly AnnotationItem[];
  format: PromptFormat;
  context?: string;
}

function formatAnnotationBody(item: NumberedAnnotation): string {
  const trimmedNote = item.note.trim();
  const tagPrefix = item.tags.length > 0 ? `[${item.tags.join(', ')}]` : '';
  const regionHint = item.kind === 'box' ? '(highlighted area)' : '';

  const parts: string[] = [];
  if (tagPrefix) parts.push(tagPrefix);
  if (trimmedNote) {
    parts.push(trimmedNote);
  } else if (!tagPrefix) {
    parts.push('Inspect and fix the visual issue marked here.');
  }
  if (regionHint) {
    parts.push(regionHint);
  }

  return parts.join(' ');
}

export function buildPrompt({
  items,
  format,
  context = '',
}: BuildPromptOptions): string {
  const numbered = getNumberedAnnotations(items);
  const trimmedContext = context.trim();

  if (numbered.length === 0) {
    const contextBlock = trimmedContext ? `\nContext: ${trimmedContext}` : '';
    if (format === 'github-issue') {
      return `## UI Feedback${contextBlock ? `\n\n**Context:** ${trimmedContext}` : ''}\n\n- [ ] _(Drop numbered pins on the screenshot to populate feedback items)_`;
    }
    return `Drop numbered pins on the screenshot to generate a paired prompt.${contextBlock}`;
  }

  if (format === 'claude-code') {
    const lines: string[] = [
      'Please fix the UI issues marked by the numbered pins in the attached annotated screenshot.',
    ];
    if (trimmedContext) {
      lines.push(`Context: ${trimmedContext}`);
    }
    lines.push('');
    for (const item of numbered) {
      lines.push(`[Pin ${item.number}] ${formatAnnotationBody(item)}`);
    }
    lines.push('');
    lines.push(
      'Locate the matching components in the codebase and apply minimal, targeted fixes for each pin without unrelated refactoring.',
    );
    return lines.join('\n');
  }

  if (format === 'chat') {
    const lines: string[] = [
      'Here is visual feedback referencing the numbered pins on the attached screenshot:',
    ];
    if (trimmedContext) {
      lines.push(`Context: ${trimmedContext}`);
    }
    lines.push('');
    for (const item of numbered) {
      lines.push(`${item.number}. ${formatAnnotationBody(item)}`);
    }
    lines.push('');
    lines.push('Please address each numbered pin concisely.');
    return lines.join('\n');
  }

  // github-issue
  const lines: string[] = ['## UI Review Feedback'];
  if (trimmedContext) {
    lines.push('');
    lines.push(`**Context:** ${trimmedContext}`);
  }
  lines.push('');
  lines.push('See attached annotated screenshot for pin locations:');
  lines.push('');
  for (const item of numbered) {
    lines.push(`- [ ] **Pin ${item.number}:** ${formatAnnotationBody(item)}`);
  }
  return lines.join('\n');
}
