import { SaveSurveyBody } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { aSurvey, CHOICE, STARS } from '../../../../../../test/survey';
import { FIELD_ERRORS } from '../copy';
import {
  bodyOf,
  draftOf,
  dropsWaiting,
  edited,
  errorsOf,
  isSame,
  newQuestion,
  switched,
  without,
  type Draft,
} from '../draft';
import { forReplacement, matchesSavedSettings } from '../review-draft';

const [SLOW, RIGHT] = CHOICE.options.map(({ id }) => ({ id }));
const survey = aSurvey({ questions: [STARS, CHOICE] });
const draft = draftOf(survey);
/** The options as they are written after each change, and what is sent after the last. */
const optionsSent = (...steps: string[]) => {
  const written = steps.reduce<Draft>(
    (held, options) => ({
      ...held,
      questions: held.questions.map((one) =>
        one.kind === 'choice' ? edited(one, { options }) : one,
      ),
    }),
    draft,
  );
  return bodyOf(written).questions[1]?.options;
};
const slow = (text = 'Too slow') => ({ id: SLOW!.id, text });
const right = (text = 'Just right') => ({ id: RIGHT!.id, text });

describe('what is saved', () => {
  it('is what came, when nothing was changed', () => {
    const body = bodyOf(draft);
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

  it.each([
    [
      'renames one and adds one, at once',
      ['Slow\nJust right\nToo fast'],
      [slow('Slow'), right(), { text: 'Too fast' }],
    ],
    [
      'adds one, then renames one',
      ['Too fast\nToo slow\nJust right', 'Too fast\nSlow\nJust right'],
      [{ text: 'Too fast' }, slow('Slow'), right()],
    ],
    [
      'renames both, then adds one between',
      ['Slow\nJust right', 'Slow\nFine', 'Slow\n\nFine', 'Slow\nOK\nFine'],
      [slow('Slow'), { text: 'OK' }, right('Fine')],
    ],
    [
      'removes one, then renames the other',
      ['\nJust right', 'Just right', 'Fine', 'Fine\nToo fast'],
      [right('Fine'), { text: 'Too fast' }],
    ],
    [
      'renames one, then removes the other',
      ['Too slow\nFine', 'Fine', 'Fine\nToo fast'],
      [right('Fine'), { text: 'Too fast' }],
    ],
    ['turns the order around', ['Just right\nToo slow'], [right(), slow()]],
    [
      'cuts one and puts it back at the end',
      ['Just right', 'Just right\n', 'Just right\nToo slow'],
      [right(), slow()],
    ],
    [
      'turns the order around by writing each anew',
      ['Just right\nJust right', 'Just right\nToo slow'],
      [right(), slow()],
    ],
    [
      'turns the order around and renames one',
      ['Just right\nToo slow', 'Just right\nSlow'],
      [right(), slow('Slow')],
    ],
    [
      'clears one and writes it anew',
      ['\nJust right', 'S\nJust right', 'Slow\nJust right'],
      [slow('Slow'), right()],
    ],
  ])('keeps each option its answers when someone %s', (_what, steps, sent) => {
    expect(optionsSent(...steps)).toEqual(sent);
  });

  it('is every finished question once it is switched off, and no half-written one', () => {
    const stars = draft.questions[0]!;
    const half = {
      ...draft,
      enabled: false,
      questions: [
        edited(stars, { text: 'Was it worth your time?' }),
        edited(draft.questions[1]!, { options: 'Just right' }),
        newQuestion('new-1'),
        newQuestion('new-2', 'What would you change?'),
      ],
    };
    const body = bodyOf(half);
    expect(body).toEqual({
      enabled: false,
      withNames: false,
      questions: [
        { ...STARS, text: 'Was it worth your time?' },
        CHOICE,
        { kind: 'stars', text: 'What would you change?', options: [] },
      ],
    });
    expect(SaveSurveyBody.safeParse(body).success).toBe(true);
  });
});

describe('answers that wait for their group', () => {
  const reworded = {
    ...draft,
    questions: draft.questions.map((one) => edited(one, { text: 'In other words?' })),
  };

  it('are dropped by any other question, and by nothing else', () => {
    expect(dropsWaiting(reworded, survey)).toBe(true);
    expect(dropsWaiting(without(draft, STARS.id), survey)).toBe(true);
    expect(dropsWaiting(draft, survey)).toBe(false);
    expect(dropsWaiting({ ...draft, withNames: true }, survey)).toBe(false);
    expect(dropsWaiting({ ...draft, enabled: false }, survey)).toBe(false);
  });

  it('may be there from before names were shown or feedback was switched off', () => {
    expect(dropsWaiting(reworded, { ...survey, withNames: true })).toBe(true);
    expect(dropsWaiting(reworded, { ...survey, enabled: false })).toBe(true);
  });

  it('are not there before the first questions are saved', () => {
    expect(dropsWaiting(draft, { ...survey, enabled: false, questions: [] })).toBe(false);
  });
});

describe('the last question', () => {
  it('stays while feedback is on', () => {
    const one = without(draft, STARS.id);
    expect(one.questions.map(({ key }) => key)).toEqual([CHOICE.id]);
    expect(without(one, CHOICE.id)).toBe(one);
    expect(without({ ...one, enabled: false }, CHOICE.id).questions).toEqual([]);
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

describe('reviewing what was saved', () => {
  it('allocates a new id for an option removed meanwhile and preserves other live ids', () => {
    const current = aSurvey({
      questions: [
        {
          ...CHOICE,
          options: [slow(), { id: '5e5e5e5e-0000-4000-8000-000000000099', text: 'Too fast' }],
        },
      ],
    });
    expect(bodyOf(forReplacement(draft, current)).questions).toEqual([
      { kind: STARS.kind, text: STARS.text, options: [] },
      { ...CHOICE, options: [slow(), { text: 'Just right' }] },
    ]);
  });

  it('does not treat an identified question that was replaced as a lost save', () => {
    const current = aSurvey({
      questions: [{ ...STARS, id: '5e5e5e5e-0000-4000-8000-000000000099' }, CHOICE],
    });
    expect(matchesSavedSettings(bodyOf(draft), current)).toBe(false);
  });
});
