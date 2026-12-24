import { describe, expect, it } from 'vitest';
import { managersLine } from '../people';

describe('who manages a team, in one line', () => {
  it.each([
    ['no one', [], false, 'No one yet'],
    ['one person', ['Ada'], false, 'Ada'],
    ['three people', ['Ada', 'Bo', 'Cy'], false, 'Ada and 2 more'],
    ['more than were read', ['Ada', 'Bo'], true, 'Ada and others'],
  ])('says %s', (_who, names, more, said) => {
    expect(managersLine(names, more)).toBe(said);
  });
});
