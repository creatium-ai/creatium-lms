import { describe, expect, it } from 'vitest';
import { AddQuestionBody, QuestionListQuery, sameAnswer, SaveQuestionBody } from '../questions.js';

const option = (text: string, right = false) => ({ text, right });
const single = (...options: unknown[]) => ({ kind: 'single', text: 'Who first?', options });
const accepts = (body: unknown): boolean => AddQuestionBody.safeParse(body).success;
const ID = '5b7a1c52-6a55-4f0e-8c0d-0c5a3f6f1a01';

describe('a question an author writes', () => {
  it.each([
    ['one right answer', single(option('A', true), option('B'))],
    [
      'several right answers',
      { ...single(option('A', true), option('B', true)), kind: 'multiple' },
    ],
    ['true or false', { ...single(option('True'), option('False', true)), kind: 'true_false' }],
    ['a short text', { kind: 'text', text: 'Who first?', accepted: ['Site lead', 'The lead'] }],
  ])('can have %s', (_, body) => {
    expect(AddQuestionBody.parse(body)).toMatchObject({ explanation: null, category: null });
  });

  it.each([
    ['no right answer', single(option('A'), option('B'))],
    ['two right answers where one can be', single(option('A', true), option('B', true))],
    ['one answer', single(option('A', true))],
    ['nine answers', single(option('0', true), ...[...'12345678'].map((text) => option(text)))],
    ['two answers that look the same', single(option('Yes  please', true), option('yes please'))],
    ['an answer named twice', single({ ...option('A', true), id: ID }, { ...option('B'), id: ID })],
    [
      'accepted answers beside options',
      { ...single(option('A', true), option('B')), accepted: ['A'] },
    ],
    [
      'a third choice beside true and false',
      { ...single(option('True', true), option('False'), option('Maybe')), kind: 'true_false' },
    ],
    ['a short text without an accepted answer', { kind: 'text', text: 'Who first?' }],
    ['a short text with options', { ...single(option('A', true), option('B')), kind: 'text' }],
    [
      'the same accepted answer twice',
      { kind: 'text', text: 'Who?', accepted: ['Lead', ' lead '] },
    ],
    ['no words', { ...single(option('A', true), option('B')), text: '  ' }],
  ])('is refused with %s', (_, body) => {
    expect(accepts(body)).toBe(false);
  });

  it('is changed only by who says what they saw', () => {
    const body = single(option('A', true), option('B'));
    expect(SaveQuestionBody.safeParse(body).success).toBe(false);
    const seenUpdatedAt = '2027-01-01T10:00:00.000Z';
    expect(SaveQuestionBody.safeParse({ ...body, seenUpdatedAt }).success).toBe(true);
  });
});

it('takes answers that differ in case, width or spaces as one', () => {
  expect(sameAnswer('  Site   LEAD ')).toBe(sameAnswer('site lead'));
  expect(sameAnswer('Site lead')).not.toBe(sameAnswer('Site leads'));
});

it('lists what is offered unless the archive is asked for', () => {
  expect(QuestionListQuery.parse({})).toMatchObject({ archived: false, limit: 25 });
  expect(QuestionListQuery.safeParse({ category: ' ' }).success).toBe(false);
});
