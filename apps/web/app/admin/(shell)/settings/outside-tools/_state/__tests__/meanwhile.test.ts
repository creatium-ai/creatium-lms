import { describe, expect, it } from 'vitest';
import { aTool } from '../../../../../../../test/outside-tools';
import { valuesOf } from '../form';
import { keptOver } from '../meanwhile';

const URLS = 'https://tool.example.org';
const [A, B, C] = [`${URLS}/a`, `${URLS}/b`, `${URLS}/c`] as const;
const opened = aTool({ redirectUris: [A], custom: { level: 'one' }, allowedFields: ['name'] });
const before = { opened, tried: [], mine: opened.allowedFields };

describe('a form of a tool that someone else saved meanwhile', () => {
  it('keeps what was typed, and says what they saved in the same box', () => {
    const typed = { ...valuesOf(opened), redirectUris: `${A}\n${C}`, custom: 'level=three' };
    const now = { ...opened, redirectUris: [A, B], custom: { level: 'two' } };
    const { values, theirs } = keptOver(typed, now, before);
    expect(values).toMatchObject({ redirectUris: `${A}\n${C}`, custom: 'level=three' });
    expect(theirs.clashes).toEqual([
      { label: 'The list of redirect addresses', theirs: `${A}, ${B}` },
      { label: 'The list of custom parameters', theirs: 'level=two' },
    ]);
    expect(theirs.hasOthers).toBe(false);
  });

  it('says what they chose about who is in a course, when I chose otherwise', () => {
    const typed = { ...valuesOf(opened), roster: 'emails' as const };
    const { values, theirs } = keptOver(typed, { ...opened, roster: 'names' }, before);
    expect(values.roster).toBe('emails');
    expect(theirs.clashes).toEqual([{ label: 'Read who is in a course', theirs: 'names only' }]);
  });

  it('takes their other changes, and says that they are there', () => {
    const typed = { ...valuesOf(opened), redirectUris: C };
    const now = { ...opened, name: 'Theirs', redirectUris: [] as string[], allowedFields: [] };
    const { values, theirs } = keptOver(typed, now, before);
    expect(values).toMatchObject({ name: 'Theirs', redirectUris: C, allowedFields: [] });
    expect(theirs).toEqual({
      clashes: [{ label: 'The list of redirect addresses', theirs: 'empty' }],
      hasOthers: true,
    });
  });

  it('names an address the other admin cleared while this admin edited it', () => {
    const withPicker = { ...opened, deepLinkUrl: A };
    const typed = { ...valuesOf(withPicker), deepLinkUrl: B };
    const now = { ...opened, deepLinkUrl: null };
    const { values, theirs } = keptOver(typed, now, { ...before, opened: withPicker });

    expect(values.deepLinkUrl).toBe(B);
    expect(theirs.clashes).toEqual([
      { label: 'Content picker address (optional)', theirs: 'empty' },
    ]);
  });

  it('distinguishes one comma-containing address from two separately stored addresses', () => {
    const typed = { ...valuesOf(opened), redirectUris: `${A},${B}` };
    const now = { ...opened, redirectUris: [B, A] };
    const { values, theirs } = keptOver(typed, now, before);
    expect(values.redirectUris).toBe(typed.redirectUris);
    expect(theirs.clashes).toEqual([
      { label: 'The list of redirect addresses', theirs: `${B}, ${A}` },
    ]);
  });

  it('has nothing to decide when they saved what was typed, in any order', () => {
    const typed = { ...valuesOf(opened), redirectUris: `${B}\n${A}` };
    const { theirs } = keptOver(typed, { ...opened, redirectUris: [A, B] }, before);
    expect(theirs.clashes).toEqual([]);
  });
});
