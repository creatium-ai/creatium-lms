import { ContextField } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { FIELD_COPY, LEARNER_FIELDS, NOTHING_SHARED, sharedText, TOOL_FIELDS } from '../fields';

describe('the words for what may be read', () => {
  it('says plainly when nothing is', () => {
    expect(sharedText([])).toBe(NOTHING_SHARED);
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
