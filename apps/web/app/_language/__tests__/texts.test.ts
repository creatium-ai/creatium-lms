import { APP_LANGUAGES, type AppLanguage } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { JOIN_WORDS } from '../../(learner)/_course/join-words';
import { LEARNER_WORDS } from '../../(learner)/_ui/words';
import { CHOOSE_WORDS, ROLE_WORDS } from '../../_lms/words';
import { ENTRY_WORDS, GOOGLE_WORDS } from '../../admin/_entry/words';
import { MESSAGE_WORDS, STATE_WORDS } from '../../admin/_ui/words';
import { LANGUAGE_WORDS } from '../words';
import { ENGLISH_BEFORE } from './english-before';

/** Only what people read: a state also says which icon and buttons it has. */
const readOf = (states: Record<string, { title: string; body: string }>) =>
  Object.fromEntries(
    Object.entries(states).map(([key, { title, body }]) => [key, { title, body }]),
  );

function textsIn(language: AppLanguage) {
  const message = MESSAGE_WORDS[language];
  return {
    entry: ENTRY_WORDS[language],
    google: GOOGLE_WORDS[language],
    message: {
      ...message,
      backTo: message.backTo('Sales'),
      adminOf: message.adminOf('Creatium LMS'),
      peopleLimit: message.peopleLimit(5),
    },
    adminStates: readOf(STATE_WORDS[language]),
    learnerStates: readOf(LEARNER_WORDS[language]),
    choose: CHOOSE_WORDS[language],
    roles: ROLE_WORDS[language],
  };
}

/** How a person gets into a course from its link, with the name of a course in each text. */
function joinTexts(language: AppLanguage) {
  const { unlisted, ...ways } = JOIN_WORDS[language];
  return {
    unlisted,
    ...Object.fromEntries(Object.entries(ways).map(([way, say]) => [way, say('Sales')])),
  };
}

/** Each text with its place, such as `entry.title`. */
function flat(value: unknown, place = ''): [string, string][] {
  if (typeof value === 'string') {
    return [[place, value]];
  }
  return Object.entries(value as object).flatMap(([key, one]) =>
    flat(one, place === '' ? key : `${place}.${key}`),
  );
}

it('keeps every English text letter for letter', () => {
  expect(textsIn('en')).toEqual(ENGLISH_BEFORE);
});

describe.each(APP_LANGUAGES.filter((language) => language !== 'en'))('%s', (language) => {
  it('has each text, and none is left empty', () => {
    const texts = flat(textsIn(language));
    expect(texts.map(([place]) => place).toSorted()).toEqual(
      flat(ENGLISH_BEFORE)
        .map(([place]) => place)
        .toSorted(),
    );
    expect(texts.filter(([, text]) => text.trim() === '')).toEqual([]);
  });

  it('leaves no text in English, but for names and words that are the same', () => {
    const english = new Map(flat(ENGLISH_BEFORE));
    const same = flat(textsIn(language)).filter(([place, text]) => english.get(place) === text);
    expect(same.map(([place]) => place)).toEqual(['entry.google', 'entry.sso', 'roles.auditor']);
  });
});

it('says one person and more people in Spanish', () => {
  expect(MESSAGE_WORDS.es.peopleLimit(1)).toContain('1 persona.');
  expect(MESSAGE_WORDS.es.peopleLimit(20)).toContain('20 personas.');
});

it('says in Spanish how to join a course from its link, with the name of the course', () => {
  const english = new Map(flat(joinTexts('en')));
  const spanish = flat(joinTexts('es'));
  expect(spanish).toHaveLength(english.size);
  expect(spanish.filter(([place, text]) => !text || english.get(place) === text)).toEqual([]);
  const unnamed = spanish.filter(([, text]) => !text.includes('“Sales”'));
  expect(unnamed.map(([place]) => place)).toEqual(['unlisted']);
});

it('names the language of the company in the choice', () => {
  expect(LANGUAGE_WORDS.en.likeCompany('English')).toBe('Same as your company (English)');
});
