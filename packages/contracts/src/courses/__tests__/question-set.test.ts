import { describe, expect, it } from 'vitest';
import { CreateCourseBody } from '../course.js';
import { AnswerQuestionBody, AskedQuestion } from '../my-questions.js';
import { QuestionSetInput } from '../question-set.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const chosen = { kind: 'questions', questionIds: [ID] };
const drawn = { kind: 'questions', category: 'Safety', count: 5 };

describe('a lesson of questions', () => {
  it('starts with 80 % to pass, as many tries as wanted, and shown answers', () => {
    const settings = { passPercent: 80, tries: null, showAnswers: true };
    expect(QuestionSetInput.parse(chosen)).toEqual({
      ...chosen,
      ...settings,
      category: null,
      count: null,
    });
    expect(QuestionSetInput.parse(drawn)).toEqual({ ...drawn, ...settings, questionIds: [] });
  });

  it.each([
    ['nothing to ask', { kind: 'questions' }],
    ['both chosen questions and a category', { ...drawn, ...chosen }],
    ['a category without a number', { ...drawn, count: null }],
    ['a number without a category', { kind: 'questions', count: 5 }],
    ['a question that is in it twice', { ...chosen, questionIds: [ID, ID.toUpperCase()] }],
    ['a pass mark of 0', { ...chosen, passPercent: 0 }],
    ['a pass mark over 100', { ...chosen, passPercent: 101 }],
    ['no tries at all', { ...chosen, tries: 0 }],
    ['more questions than fit', { ...drawn, count: 51 }],
  ])('refuses %s', (_what, set) => {
    expect(QuestionSetInput.safeParse(set).success).toBe(false);
  });

  it('is only ever a lesson, never a whole course', () => {
    expect(CreateCourseBody.safeParse({ title: 'Safety', content: chosen }).success).toBe(false);
  });
});

describe('a question that is asked', () => {
  it('never says what is right', () => {
    const asked = AskedQuestion.parse({
      kind: 'single',
      text: 'Who?',
      options: [{ id: ID, text: 'You', right: true }],
      accepted: ['You'],
      explanation: 'So it is.',
    });
    expect(asked).toEqual({ kind: 'single', text: 'Who?', options: [{ id: ID, text: 'You' }] });
  });

  it.each([
    ['no option', { optionIds: [] }],
    ['only spaces', { text: '  ' }],
    ['options and words', { optionIds: [ID], text: 'You' }],
  ])('is not answered by %s', (_what, answer) => {
    expect(AnswerQuestionBody.safeParse({ place: 1, answer }).success).toBe(false);
  });
});
