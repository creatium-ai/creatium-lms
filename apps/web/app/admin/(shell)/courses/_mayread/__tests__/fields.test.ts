import { ContextField } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { introOf } from '../copy';
import { FIELD_COPY, LEARNER_FIELDS, sharedText, TOOL_FIELDS } from '../fields';

describe('the words for what may be read', () => {
  it('distinguishes empty field settings from memory for both practice types', () => {
    for (const kind of ['coach', 'roleplay'] as const) {
      expect(introOf(kind)).toMatch(
        /memory.*five lessons.*summaries.*scores.*completed courses.*dates/i,
      );
    }
    expect(sharedText([])).toBe('No profile or connected app fields selected');
  });

  it('names the fields in one order, whatever order they were allowed in', () => {
    expect(sharedText(['skills', 'role'])).toBe('May read: job role, skills to work on');
  });

  it('has a name of its own for every field the API knows', () => {
    const labels = ContextField.options.map((field) => FIELD_COPY[field].label);
    expect(new Set(labels).size).toBe(ContextField.options.length);
  });

  it('offers every field the API knows, once', () => {
    expect([...LEARNER_FIELDS, ...TOOL_FIELDS].sort()).toEqual([...ContextField.options].sort());
  });
});
