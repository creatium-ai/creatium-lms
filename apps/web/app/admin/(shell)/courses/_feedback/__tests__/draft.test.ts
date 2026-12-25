import { SaveSurveyBody } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { aSurvey, CHOICE, STARS } from '../../../../../../test/survey';
import { FIELD_ERRORS } from '../copy';
import { bodyOf, draftOf, errorsOf, isSame, newQuestion, switched, type Draft } from '../draft';

const [SLOW, RIGHT] = CHOICE.options.map(({ id }) => ({ id }));
const survey = aSurvey({ questions: [STARS, CHOICE] });
const draft = draftOf(survey);
const withOptions = (options: string): Draft => ({
  ...draft,
  questions: draft.questions.map((one) => (one.kind === 'choice' ? { ...one, options } : one)),
});
const optionsSent = (options: string) => bodyOf(withOptions(options), survey).questions[1]?.options;

describe('what is saved', () => {
  it('is what came, when nothing was changed', () => {
    const body = bodyOf(draft, survey);
    expect(body).toEqual({ enabled: true, withNames: false, questions: survey.questions });
    expect(SaveSurveyBody.safeParse(body).success).toBe(true);
    expect(isSame(draft, draftOf(survey))).toBe(true);
  });

  it('keeps the answers of an option that moved, and of one said in other words', () => {
    expect(optionsSent('Just right\nToo slow')).toEqual([
      { id: RIGHT!.id, text: 'Just right' },
      { id: SLOW!.id, text: 'Too slow' },
    ]);
    expect(optionsSent('Slow\n\n Just right ')).toEqual([
      { id: SLOW!.id, text: 'Slow' },
      { id: RIGHT!.id, text: 'Just right' },
    ]);
  });

  it('gives a line that was added no answers of another', () => {
    expect(optionsSent('Far too slow\nToo slow\nJust right')).toEqual([
      { text: 'Far too slow' },
      { id: SLOW!.id, text: 'Too slow' },
      { id: RIGHT!.id, text: 'Just right' },
    ]);
  });

  it('is the saved questions once it is switched off, whatever was half written', () => {
    const half = { ...draft, enabled: false, questions: [newQuestion('new-1')] };
    expect(bodyOf(half, survey)).toEqual({
      enabled: false,
      withNames: false,
      questions: survey.questions,
    });
  });
});

describe('switching on', () => {
  it('starts with one question, and keeps those there are', () => {
    const none = draftOf(aSurvey({ enabled: false, questions: [] }));
    const [first] = switched(none, true).questions;
    expect(first).toMatchObject({ kind: 'stars', text: 'How useful was this course?' });
    expect(switched(draft, true).questions).toEqual(draft.questions);
  });
});

describe('what has to be put right', () => {
  const choice = { ...newQuestion('new-1'), kind: 'choice' as const, text: 'Pace?' };

  it.each([
    ['Yes', FIELD_ERRORS.few],
    ['1\n2\n3\n4\n5\n6\n7', FIELD_ERRORS.many],
    [`Yes\n${'a'.repeat(81)}`, FIELD_ERRORS.long],
    ['Yes\nyes', FIELD_ERRORS.same],
  ])('is said of the options %j', (options, error) => {
    expect(errorsOf({ ...choice, options })).toEqual({ options: error });
  });

  it('is nothing for a good one, and the words of an empty one', () => {
    expect(errorsOf({ ...choice, options: 'Yes\nNo' })).toEqual({});
    expect(errorsOf(newQuestion('new-1'))).toEqual({ text: FIELD_ERRORS.question });
  });
});
