import { AddQuestionBody } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { aQuestion } from '../../../../../../test/questions';
import { bodyOf, draftOf, errorsOf, newDraft, ticked } from '../draft';

describe('the draft of a question', () => {
  it('keeps the ids of its answers when it is changed, and has new ones in a copy', () => {
    const question = aQuestion();
    expect(bodyOf(draftOf(question, false)).options).toEqual(question.options);
    expect(bodyOf(draftOf(question, true)).options).toEqual(
      question.options.map(({ text, right }) => ({ text, right })),
    );
  });

  it('has one right answer at a time where only one can be', () => {
    const draft = draftOf(aQuestion(), false);
    const [first, second] = draft.options;
    const rightOf = (next: typeof draft) => next.options.map(({ right }) => right);
    expect(rightOf(ticked(draft, second?.key ?? '', true))).toEqual([false, true]);
    expect(rightOf(ticked(draft, first?.key ?? '', false))).toEqual([false, false]);
    const several = { ...draft, kind: 'multiple' as const };
    expect(rightOf(ticked(several, second?.key ?? '', true))).toEqual([true, true]);
  });

  it('sends true or false as two answers, and reads it back', () => {
    const draft = { ...newDraft(), kind: 'true_false' as const, text: 'It is.', truth: false };
    const body = bodyOf(draft);
    expect(AddQuestionBody.parse(body).options.map(({ right }) => right)).toEqual([false, true]);
    const options = body.options.map((option, index) => ({ ...option, id: String(index) }));
    expect(draftOf(aQuestion({ kind: 'true_false', options }), false).truth).toBe(false);
  });

  it('takes each line of a short text as an accepted answer', () => {
    const draft = {
      ...newDraft(),
      kind: 'text' as const,
      text: 'Who?',
      accepted: 'Asha\n\nA. Rao',
    };
    expect(bodyOf(draft)).toMatchObject({ options: [], accepted: ['Asha', 'A. Rao'] });
    expect(errorsOf(draft)).toEqual({});
  });

  it('says what has to be put right', () => {
    expect(Object.keys(errorsOf(newDraft())).sort()).toEqual(['options', 'text']);
    const text = { ...newDraft(), kind: 'text' as const, text: 'Who?' };
    expect(Object.keys(errorsOf(text))).toEqual(['accepted']);
    const truth = { ...newDraft(), kind: 'true_false' as const, text: 'It is.' };
    expect(errorsOf(truth)).toEqual({ options: 'Choose what is right.' });
  });
});
