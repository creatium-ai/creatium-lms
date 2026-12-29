import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { CHANGED_MEANWHILE } from '../../_copy/reasons';
import { ChangedMeanwhile } from '../ChangedMeanwhile';
import { MEANWHILE_COPY as C } from '../form-copy';

const NAME = { label: 'Course name', theirs: '“Theirs”' };
const A_PICTURE = { label: C.picture, theirs: C.different };
type Theirs = Parameters<typeof ChangedMeanwhile>[0]['theirs'];

const told = (theirs: Theirs, lead?: string): string =>
  renderInTheme(<ChangedMeanwhile theirs={theirs} lead={lead} />).container.textContent ?? '';
const said = (...sentences: string[]): string => sentences.join('');

afterEach(cleanup);

describe('what is said of a course that was saved elsewhere meanwhile', () => {
  it('names who it was for a name change', () => {
    expect(told({ clashes: [NAME], hasOthers: false })).toBe(
      said(CHANGED_MEANWHILE, C.isNow(NAME.label, NAME.theirs), C.decide),
    );
  });

  it('does not attribute a picture that may have been generated automatically', () => {
    const words = told({ clashes: [A_PICTURE], hasOthers: false });
    expect(words).toBe(said(C.changedSince, C.isNow(C.picture, C.different), C.decideSince));
    expect(words).not.toMatch(/someone|their|upload/i);
  });

  it.each([
    ['a name beside it', { clashes: [NAME, A_PICTURE], hasOthers: false }],
    ['something that is in the form now', { clashes: [A_PICTURE], hasOthers: true }],
  ])('names someone for %s, and leaves open whose the picture is', (_, theirs) => {
    const words = told(theirs);
    expect(words.startsWith(CHANGED_MEANWHILE)).toBe(true);
    expect(words).toContain(C.isNow(C.picture, C.different));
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
