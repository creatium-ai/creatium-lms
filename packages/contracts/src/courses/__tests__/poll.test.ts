import { describe, expect, it } from 'vitest';
import { AnswerPollBody, MAX_POLL_OPTIONS, PollInput } from '../poll.js';

const ONE = '77777777-7777-4777-8777-77777777770a';
const poll = (texts: string[], more: object = {}) => ({
  kind: 'poll',
  question: ' What helps? ',
  options: texts.map((text) => ({ text })),
  ...more,
});
const isPoll = (value: unknown): boolean => PollInput.safeParse(value).success;

describe('a poll', () => {
  it('is anonymous, takes one answer and shows its results unless told otherwise', () => {
    expect(PollInput.parse(poll([' Practice', 'A checklist']))).toEqual({
      kind: 'poll',
      question: 'What helps?',
      options: [{ text: 'Practice' }, { text: 'A checklist' }],
      many: false,
      showResults: 'after_answer',
      withNames: false,
    });
  });

  it('has 2 to 10 different answers', () => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => `Answer ${index}`);
    expect(
      [1, 2, MAX_POLL_OPTIONS, MAX_POLL_OPTIONS + 1].map((n) => isPoll(poll(many(n)))),
    ).toEqual([false, true, true, false]);
    expect(isPoll(poll(['Yes', ' yes']))).toBe(false);
    expect(isPoll(poll(['Yes', '']))).toBe(false);
    expect(isPoll(poll(['Yes', 'No\nNever']))).toBe(false);
    const twice = [
      { id: ONE, text: 'Yes' },
      { id: ONE.toUpperCase(), text: 'No' },
    ];
    expect(isPoll(poll([], { options: twice }))).toBe(false);
    expect(isPoll(poll(['Yes', 'No'], { question: ' ' }))).toBe(false);
  });

  it('takes an answer that names each pick once and says what was told about names', () => {
    const isAnswer = (value: object) => AnswerPollBody.safeParse(value).success;
    expect(isAnswer({ optionIds: [ONE], withNames: false })).toBe(true);
    expect(isAnswer({ optionIds: [ONE] })).toBe(false);
    expect(isAnswer({ optionIds: [], withNames: false })).toBe(false);
    expect(isAnswer({ optionIds: [ONE, ONE.toUpperCase()], withNames: false })).toBe(false);
  });
});
