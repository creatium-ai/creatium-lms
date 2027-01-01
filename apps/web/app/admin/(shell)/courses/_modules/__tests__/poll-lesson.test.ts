import { describe, expect, it } from 'vitest';
import { aPoll, CALLS, LIST } from '../../../../../../test/poll';
import type { DraftItem } from '../draft';
import { OPENING_COPY, openingValues } from '../opening';
import { POLL_ERRORS } from '../poll-copy';
import { checkPoll, emptyPoll, pollValuesOf, type PollValues } from '../poll-lesson';

const typed = (changes: Partial<PollValues> = {}): PollValues => ({
  ...emptyPoll(),
  question: 'What would help you most?',
  answers: [CALLS, LIST],
  ...changes,
});
const added = (values: PollValues, was: DraftItem | null = null) => {
  const checked = checkPoll(values, was, 'new-1');
  return checked.ok ? checked.item : checked.errors;
};
const empty = { id: 'e', text: ' ' };

describe('a poll as it is typed', () => {
  it('is called after its question, unless it has a name of its own', () => {
    expect(added(typed())).toEqual({
      key: 'new-1',
      id: null,
      started: false,
      title: 'What would help you most?',
      description: null,
      optional: false,
      content: aPoll(),
    });
    expect(added(typed({ title: ' Your say ' }))).toMatchObject({ title: 'Your say' });
  });

  it('leaves out an empty line only while two answers are left', () => {
    expect(added(typed({ answers: [CALLS, empty, LIST] }))).toMatchObject({ content: aPoll() });
    expect(added(typed({ answers: [CALLS, empty] }))).toEqual({
      answers: { e: POLL_ERRORS.empty },
    });
  });

  it('says what is missing, and which answer is there twice', () => {
    const again = { ...LIST, text: ' practice CALLS' };
    expect(added(typed({ question: ' ', answers: [CALLS, again] }))).toEqual({
      question: POLL_ERRORS.question,
      answers: { [LIST.id]: POLL_ERRORS.twice },
    });
  });

  it('can open some days after the start, and keeps that when it changes', () => {
    const after = (days: string) =>
      typed({ opens: { ...openingValues(null), way: 'after', days } });
    const was = added(after('7')) as DraftItem;
    expect(was.opens).toEqual({ afterDays: 7 });
    expect(added(pollValuesOf(was), was)).toMatchObject({ opens: { afterDays: 7 } });
    expect(added(after('soon'))).toEqual({ opens: OPENING_COPY.daysWrong });
  });

  it('follows a changed question with its name, and keeps the ids of its answers', () => {
    const was = added(typed()) as DraftItem;
    const values = pollValuesOf(was);
    expect(values.title).toBe('');
    expect(added({ ...values, question: 'What helps?' }, was)).toMatchObject({
      title: 'What helps?',
      content: { question: 'What helps?', options: [CALLS, LIST] },
    });
  });
});
