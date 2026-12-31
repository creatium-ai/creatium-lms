import { describe, expect, it } from 'vitest';
import { aSurvey, CHOICE, STARS, WORDS } from '../../../../../../test/survey';
import { draftOf, edited, newQuestion } from '../draft';
import { changesOf } from '../review-changes';

const SAVED = aSurvey();
const DRAFT = draftOf(SAVED);
const [stars, choice, words] = DRAFT.questions as [
  (typeof DRAFT.questions)[number],
  (typeof DRAFT.questions)[number],
  (typeof DRAFT.questions)[number],
];
const asks = (...questions: typeof DRAFT.questions) => ({ ...DRAFT, questions });

describe('what a draft changes of the saved settings', () => {
  it.each([
    ['nothing', DRAFT, []],
    ['feedback', { ...DRAFT, enabled: false }, ['Feedback is switched off']],
    ['the names', { ...DRAFT, withNames: true }, ['Names are shown with new answers']],
    [
      'the words of a question',
      asks(edited(stars, { text: 'Was it useful?' }), choice, words),
      [`Question changed: “${STARS.text}” to “Was it useful?”`],
    ],
    [
      'the options of a question',
      asks(stars, edited(choice, { options: 'Too slow\nToo fast' }), words),
      [`Other ways to answer: ${CHOICE.text}`],
    ],
    [
      'a new question',
      asks(stars, choice, words, newQuestion('new', 'Anything else?')),
      ['New question: Anything else?'],
    ],
    ['one question less', asks(stars, words), [`Question removed: ${CHOICE.text}`]],
    ['the order', asks(choice, stars, words), ['The questions are in another order']],
  ])('says %s', (_case, draft, lines) => {
    expect(changesOf(draft, SAVED)).toEqual(lines);
  });

  it('calls a question new again that was deleted in the meantime', () => {
    const saved = aSurvey({ questions: [STARS, WORDS], withNames: true });
    expect(changesOf(DRAFT, saved)).toEqual([
      'Names are hidden on new answers',
      `New question: ${CHOICE.text}`,
    ]);
  });
});
