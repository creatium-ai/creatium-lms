import { describe, expect, it } from 'vitest';
import { fileNameOf, learnersFileHref, statusOf, withStatus } from '../learner-filter';

describe('the filter in the address', () => {
  it.each([
    ['late', 'late'],
    ['finished', 'finished'],
    ['not_finished', 'not_finished'],
    ['all', 'all'],
    [undefined, 'all'],
    ['overdue', 'all'],
    [['late', 'finished'], 'all'],
  ])('%j is read as %s', (raw, status) => {
    expect(statusOf(raw)).toBe(status);
  });

  it('keeps what else the address holds, and is left out for everyone', () => {
    expect(withStatus('/a?course=Fire+safety', 'late')).toBe('/a?course=Fire+safety&status=late');
    expect(withStatus('/a?course=Fire+safety', 'all')).toBe('/a?course=Fire+safety');
    expect(withStatus('/a', 'late')).toBe('/a?status=late');
    expect(withStatus('/a', 'all')).toBe('/a');
  });
});

describe('the file', () => {
  it('is asked for with the filter', () => {
    expect(learnersFileHref('c1', 'late')).toBe('/admin/analytics/c1/export?status=late');
    expect(learnersFileHref('c1', 'all')).toBe('/admin/analytics/c1/export?status=all');
  });

  it.each([
    ['Fire safety', 'Fire safety'],
    ['Café “à la carte”', 'Café “à la carte”'],
    ['Q1/Q2: what\\why? <new> "x" |*', 'Q1 Q2 what why new x'],
    ['  ..hidden. ', 'hidden'],
    ['???', 'learners'],
    ['x'.repeat(200), 'x'.repeat(80)],
  ])('of %j is named %j', (title, name) => {
    expect(fileNameOf(title)).toBe(name);
  });
});
