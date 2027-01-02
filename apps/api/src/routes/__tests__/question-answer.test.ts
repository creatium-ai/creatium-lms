import { describe, expect, it } from 'vitest';
import { judgeOf, toShown } from '../question-answer.js';

const [A, B, C] = ['a', 'b', 'c'].map((last) => `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${last}`);
const asked = (kind: 'single' | 'multiple' | 'true_false' | 'text', right: string[]) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaf',
  kind,
  text: 'Which?',
  options: [A, B, C].map((id, at) => ({ id, text: `Option ${at + 1}`, right: right.includes(id) })),
  accepted: [],
  explanation: 'Why it is so.',
});
const typed = { ...asked('text', []), options: [], accepted: ['Cold call', 'Café'] };

describe('whether an answer is right', () => {
  it('is one option, and keeps its words', () => {
    const question = asked('single', [B]);
    expect(judgeOf({ optionIds: [B] })(question)).toEqual({
      optionIds: [B],
      words: ['Option 2'],
      right: true,
    });
    expect(judgeOf({ optionIds: [A] })(question)?.right).toBe(false);
  });

  it.each([
    ['all of them in any order', [C, A], true],
    ['only some of them', [A], false],
    ['one too many', [A, B, C], false],
  ])('is, with several right answers, %s', (_what, optionIds, right) => {
    expect(judgeOf({ optionIds })(asked('multiple', [A, C]))?.right).toBe(right);
  });

  it.each([
    ['cold  CALL', true],
    ['Cold', false],
  ])('is for a short text an accepted answer, whatever its case: %s', (text, right) => {
    expect(judgeOf({ text })(typed)).toEqual({ optionIds: [], words: [text], right });
  });

  it.each([
    ['two options where one is right', { optionIds: [A, B] }, asked('single', [A])],
    ['the same option twice', { optionIds: [A, A] }, asked('multiple', [A])],
    ['an option of another question', { optionIds: [typed.id] }, asked('multiple', [A])],
    ['words for options', { text: 'Option 1' }, asked('single', [A])],
    ['an option for a short text', { optionIds: [A] }, typed],
  ])('is not asked of %s', (_what, answer, question) => {
    expect(judgeOf(answer)(question)).toBeUndefined();
  });
});

it('shows what is right after the answer', () => {
  expect(toShown(asked('multiple', [A, C]), false)).toEqual({
    right: false,
    rightOptionIds: [A, C],
    accepted: [],
    explanation: 'Why it is so.',
  });
});
