import { isSamePolicy, pageOfText, type PageDoc, type PolicyWords } from '@open-lms/contracts';
import { isSamePolicyContent, pageOfPolicyText } from '@open-lms/db';
import { expect, it } from 'vitest';

const TEXTS = [
  '',
  '\n',
  'One',
  'One\nTwo',
  'One\n\nTwo',
  'One\n \t\n\n\nTwo\n',
  '\n\nOne\n\n',
  '1. One\n  a) \tTwo\n\t\n\tb) Three\n ',
];
const text = (words: string): PolicyWords => ({ kind: 'text', text: words });
const page = (doc: PageDoc): PolicyWords => ({ kind: 'page', doc });
const bold = (level: 2 | 3): PageDoc => ({
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level }, content: [{ type: 'text', text: 'Rules' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'One', marks: [{ type: 'bold' }] }] },
  ],
});
const POLICIES: PolicyWords[] = [
  ...TEXTS.flatMap((words) => [text(words), page(pageOfText(words))]),
  page(bold(2)),
  page(bold(3)),
  { kind: 'link', url: 'https://example.test/one' },
  { kind: 'link', url: 'https://example.test/two' },
];

// One rule in two packages, as neither uses the other.
it('is the same page for a plain text in both', () => {
  expect(TEXTS.map(pageOfPolicyText)).toEqual(TEXTS.map(pageOfText));
});

it('says of every two policies the same: whether people read something else', () => {
  const pairs = POLICIES.flatMap((one) => POLICIES.map((other) => [one, other] as const));
  const answers = pairs.map(([one, other]) => isSamePolicy(one, other));
  expect(pairs.map(([one, other]) => isSamePolicyContent(one, other))).toEqual(answers);
  expect(new Set(answers)).toEqual(new Set([true, false]));
});
