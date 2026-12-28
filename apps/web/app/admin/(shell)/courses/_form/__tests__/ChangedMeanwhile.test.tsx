import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { CHANGED_MEANWHILE } from '../../_copy/reasons';
import { ChangedMeanwhile } from '../ChangedMeanwhile';
import { MEANWHILE_COPY as C } from '../form-copy';

const NAME = { label: 'Course name', theirs: '“Theirs”' };
const THEIR_PICTURE = { label: C.picture, theirs: C.uploaded };
const A_PICTURE = { label: C.picture, theirs: C.uploadedSince };
type Theirs = Parameters<typeof ChangedMeanwhile>[0]['theirs'];

const told = (theirs: Theirs, lead?: string): string =>
  renderInTheme(<ChangedMeanwhile theirs={theirs} lead={lead} />).container.textContent ?? '';
const said = (...sentences: string[]): string => sentences.join('');

afterEach(cleanup);

describe('what is said of a course that was saved elsewhere meanwhile', () => {
  it.each([
    ['a name', NAME],
    ['a picture that is not mine', THEIR_PICTURE],
  ])('names who it was for %s', (_, clash) => {
    expect(told({ clashes: [clash], hasOthers: false, mayBeMine: false })).toBe(
      said(CHANGED_MEANWHILE, C.isNow(clash.label, clash.theirs), C.decide),
    );
  });

  it('names nobody for a picture that may be mine', () => {
    const words = told({ clashes: [A_PICTURE], hasOthers: false, mayBeMine: true });
    expect(words).toBe(said(C.changedSince, C.isNow(C.picture, C.uploadedSince), C.decideSince));
    expect(words).not.toMatch(/someone|their/i);
  });

  it.each([
    ['a name beside it', { clashes: [NAME, A_PICTURE], hasOthers: false }],
    ['something that is in the form now', { clashes: [A_PICTURE], hasOthers: true }],
  ])('names someone for %s, and leaves open whose the picture is', (_, theirs) => {
    const words = told({ ...theirs, mayBeMine: true });
    expect(words.startsWith(CHANGED_MEANWHILE)).toBe(true);
    expect(words).toContain(C.isNow(C.picture, C.uploadedSince));
    expect(words).toContain(C.decideSince);
    expect(words).not.toContain(C.decide);
    expect(words.includes(C.others)).toBe(theirs.hasOthers);
  });

  it('starts with the words it is given for something else than a course', () => {
    const words = told({ clashes: [NAME], hasOthers: false }, 'Another page changed.');
    expect(words).toBe(said('Another page changed.', C.isNow(NAME.label, NAME.theirs), C.decide));
  });

  it('says when what is there could not be read', () => {
    expect(told(null)).toBe(said(CHANGED_MEANWHILE, C.notRead));
  });
});
