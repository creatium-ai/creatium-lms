import { MAX_POLICY_TEXT, type CompanyPolicy, type PageDoc } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { WRONG } from '../../_copy';
import { draftOf, errorsOf, givenOf, hasNewWords } from '../draft';

const docOf = (text: string): PageDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const POLICY: CompanyPolicy = {
  ...{ id: '11111111-1111-4111-8111-111111111111', title: 'Rules', mustAccept: true },
  ...{ content: { kind: 'text', text: 'Be kind.' }, version: 1, revision: 1 },
  ...{ publishedAt: '2026-12-30T10:00:00.000Z', accepted: 0, people: 4, stoppedAt: null },
};

describe('a policy of plain text', () => {
  it('opens as a page, and is saved as one', () => {
    const draft = draftOf(POLICY);
    expect(draft).toMatchObject({ kind: 'page', doc: docOf('Be kind.') });
    expect(givenOf(draft).content).toEqual({ kind: 'page', doc: docOf('Be kind.') });
  });

  it('has no new words before they change', () => {
    const draft = draftOf(POLICY);
    expect(hasNewWords(POLICY, draft)).toBe(false);
    expect(hasNewWords(POLICY, { ...draft, doc: docOf('Be kinder.') })).toBe(true);
    expect(hasNewWords(POLICY, { ...draft, title: 'More rules' })).toBe(true);
  });
});

describe('what is wrong with a page', () => {
  const draft = { ...draftOf(null), title: 'Rules' };

  it.each([
    ['nothing', docOf('Be kind.'), undefined],
    ['no words', { type: 'doc', content: [{ type: 'horizontalRule' }] } as PageDoc, WRONG.text],
    ['too many', docOf('a'.repeat(MAX_POLICY_TEXT + 1)), WRONG.tooLong],
  ])('is %s', (_what, doc, text) => {
    expect(errorsOf({ ...draft, doc }).text).toBe(text);
  });
});
