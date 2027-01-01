import type { CourseSurvey } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { answered, aSurvey, STARS, WORDS } from '../../../../../../test/survey';
import { moreTextsAction, readFeedbackAction, saveFeedbackAction } from '../actions';
import { FEEDBACK_COPY, FIELD_ERRORS } from '../copy';
import { FeedbackScreen } from '../FeedbackScreen';
import type { FirstTexts } from '../load';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../actions', () => ({
  saveFeedbackAction: vi.fn(),
  moreTextsAction: vi.fn(),
  readFeedbackAction: vi.fn(),
}));

const OFF = aSurvey({ enabled: false, questions: [] });
const emptySettings = { enabled: false, withNames: false, questions: [] };
const show = (survey: CourseSurvey, texts: FirstTexts = {}) =>
  renderInTheme(
    <FeedbackScreen
      view={{ kind: 'page', course: { id: 'c1', title: 'Closing a sale' }, survey, texts }}
    />,
  );
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => act(async () => void fireEvent.click(button(name)));
const ask = () => fireEvent.click(screen.getByRole('switch', { name: 'Ask for feedback' }));
const question = (number: number) =>
  within(screen.getByRole('group', { name: `Question ${number}` }));
const write = (number: number, value: string) =>
  fireEvent.change(question(number).getByLabelText(`Question ${number}`), { target: { value } });

beforeEach(() => {
  vi.mocked(saveFeedbackAction).mockReset().mockResolvedValue({ ok: true, survey: aSurvey() });
  vi.mocked(moreTextsAction).mockReset();
  vi.mocked(readFeedbackAction).mockReset();
});
afterEach(cleanup);

describe('what a course asks', () => {
  it('is one good question the moment it is switched on, saved with one press', async () => {
    show(OFF);
    expect(screen.queryByRole('group', { name: 'Question 1' })).toBeNull();
    ask();
    await press('Save');
    expect(saveFeedbackAction).toHaveBeenCalledWith('c1', {
      enabled: true,
      withNames: false,
      questions: [{ kind: 'stars', text: 'How useful was this course?', options: [] }],
      was: emptySettings,
    });
    expect(screen.getByText('Saved.')).toBeTruthy();
  });

  it('keeps new questions that are saved before feedback is on', async () => {
    show(OFF);
    ask();
    await press('Add a question');
    write(2, 'What would you change?');
    ask();
    await press('Save');
    expect(saveFeedbackAction).toHaveBeenCalledWith('c1', {
      enabled: false,
      withNames: false,
      questions: [
        { kind: 'stars', text: 'How useful was this course?', options: [] },
        { kind: 'text', text: 'What would you change?', options: [] },
      ],
      was: emptySettings,
    });
  });

  it('says when a change to the questions drops answers', () => {
    show(aSurvey({ questions: [STARS] }));
    expect(screen.queryByText(FEEDBACK_COPY.dropsWaiting)).toBeNull();
    write(1, 'Was it worth your time?');
    expect(screen.getByText(FEEDBACK_COPY.dropsWaiting)).toBeTruthy();
  });

  it('says so too while names are shown, for answers from before', () => {
    show(aSurvey({ questions: [STARS], withNames: true }));
    write(1, 'Was it worth your time?');
    expect(screen.getByText(FEEDBACK_COPY.dropsWaiting)).toBeTruthy();
  });

  it('is not saved while a question is empty, and goes to it', async () => {
    show(aSurvey({ questions: [STARS] }));
    await press('Add a question');
    await press('Save');
    expect(saveFeedbackAction).not.toHaveBeenCalled();
    expect(screen.getByText(FIELD_ERRORS.question)).toBeTruthy();
    expect(document.activeElement).toBe(question(2).getByLabelText('Question 2'));
    write(2, 'What would you change?');
    expect(screen.queryByText(FIELD_ERRORS.question)).toBeNull();
  });

  it('has five questions at most', async () => {
    show(aSurvey({ questions: [STARS] }));
    await press('Add a question');
    await press('Add a question');
    await press('Add a question');
    await press('Add a question');
    expect(screen.queryByRole('button', { name: 'Add a question' })).toBeNull();
  });

  it('says how names are shown, for each choice', () => {
    show(aSurvey());
    expect(screen.getByText(/^Only for answers from now on\. .*groups of 3/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show names with the answers' }));
    expect(screen.getByText(/^Only for answers from now on\. Learners are told/)).toBeTruthy();
  });

  it('asks before a question goes that has answers', async () => {
    show(answered());
    await press('Remove question 1');
    expect(screen.getByText(/Its 12 answers/)).toBeTruthy();
    await press('Remove');
    expect(screen.queryByRole('group', { name: 'Question 3' })).toBeNull();
  });

  it('always has a question to ask: the last one cannot be removed', async () => {
    show(aSurvey({ questions: [STARS, WORDS] }));
    await press('Remove question 2');
    expect(question(1).getByLabelText('Question 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Remove question/ })).toBeNull();
    await press('Add a question');
    expect(screen.getAllByRole('button', { name: /^Remove question/ })).toHaveLength(2);
  });

  it('cannot be changed while it is being saved, and keeps the focus', async () => {
    let answer: (saved: { ok: true; survey: CourseSurvey }) => void = () => undefined;
    vi.mocked(saveFeedbackAction).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show(aSurvey());
    const field = question(1).getByLabelText<HTMLInputElement>('Question 1');
    write(1, 'Was it useful?');
    field.focus();
    await act(async () => void fireEvent.submit(field.form!));
    const fields = [
      ...screen.getAllByRole('textbox'),
      ...screen.getAllByRole('combobox'),
      ...screen.getAllByRole('button', { name: /^Remove question|Add a question/ }),
      screen.getByRole('switch'),
      screen.getByRole('checkbox'),
    ];
    expect(fields.filter((one) => !one.matches(':disabled'))).toEqual([]);
    write(1, 'Too late');
    expect(field.value).toBe('Was it useful?');
    await press('Save');
    expect(saveFeedbackAction).toHaveBeenCalledTimes(1);
    field.blur();
    await act(async () => answer({ ok: true, survey: aSurvey() }));
    expect(field.disabled).toBe(false);
    expect(document.activeElement).toBe(field);
  });

  it('keeps what was written when it was not saved', async () => {
    vi.mocked(saveFeedbackAction).mockRejectedValue(new Error('offline'));
    show(aSurvey());
    write(1, 'Was it useful?');
    await press('Save');
    expect(screen.getByText(/may not have been saved/)).toBeTruthy();
    expect(screen.getByDisplayValue('Was it useful?')).toBeTruthy();
  });

  it('keeps the editor draft and the original settings after a conflicting save', async () => {
    const reason =
      'Someone changed feedback settings. Review the saved settings before trying again.';
    vi.mocked(saveFeedbackAction).mockResolvedValue({ ok: false, reason });
    show(aSurvey({ questions: [STARS], withNames: true }));
    const draft = 'Was it useful?';
    const was = { enabled: true, withNames: true, questions: [STARS] };
    write(1, draft);
    await press('Save');
    expect(screen.getByRole('alert').textContent).toContain(reason);
    expect(screen.getByDisplayValue(draft)).toBeTruthy();
    expect(saveFeedbackAction).toHaveBeenCalledTimes(1);
    expect(saveFeedbackAction).toHaveBeenCalledWith('c1', {
      ...was,
      questions: [{ ...STARS, text: draft }],
      was,
    });
  });
});

describe('what people answered', () => {
  const results = () => within(screen.getByRole('region', { name: 'Answers' }));

  it('is not there before there is an answer', () => {
    show(aSurvey());
    expect(screen.queryByRole('region', { name: 'Answers' })).toBeNull();
  });

  it('is an average, a count for every option, and the words', async () => {
    const by = { id: 'p1', name: 'Grace Mbeki', at: '2026-12-14T09:00:00.000Z' };
    show(answered(), { [WORDS.id]: { items: [{ text: 'More practice.', by }], nextCursor: 'b' } });
    expect(results().getByText('4.3 of 5')).toBeTruthy();
    const counts = results().getAllByRole('definition');
    expect(counts.map((count) => count.textContent)).toEqual(['0', '11']);
    expect(results().getByText('Grace Mbeki, 14 Dec 2026')).toBeTruthy();
    vi.mocked(moreTextsAction).mockResolvedValue({
      ok: true,
      page: { items: [{ text: 'A checklist.' }], nextCursor: null },
    });
    await press('Show more');
    expect(moreTextsAction).toHaveBeenCalledWith({
      courseId: 'c1',
      questionId: WORDS.id,
      cursor: 'b',
    });
    expect(results().getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe('reviewing a conflicting save', () => {
  it('keeps the draft and replaces the saved settings only after reviewing them', async () => {
    const source = aSurvey({ questions: [STARS], withNames: true });
    const current = aSurvey({ questions: [WORDS], withNames: false });
    vi.mocked(saveFeedbackAction)
      .mockResolvedValueOnce({ ok: false, reason: 'The saved settings changed.', review: current })
      .mockResolvedValueOnce({ ok: true, survey: aSurvey() });
    show(source);
    write(1, 'Was it useful?');
    await press('Save');

    expect(screen.getByDisplayValue('Was it useful?')).toBeTruthy();
    await press('Review saved settings');
    const review = within(screen.getByRole('alertdialog', { name: 'Review saved settings' }));
    expect(review.getByText(WORDS.text)).toBeTruthy();
    expect(review.getByText('Names are hidden')).toBeTruthy();
    const changes = within(review.getByRole('region', { name: 'What changes' }));
    expect(changes.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'Names are shown with new answers',
      'New question: Was it useful?',
      `Question removed: ${WORDS.text}`,
      'Answers without a name that are not shown yet are dropped',
    ]);
    expect(saveFeedbackAction).toHaveBeenCalledTimes(1);
    await press('Cancel');
    expect(screen.getByDisplayValue('Was it useful?')).toBeTruthy();

    await press('Review saved settings');
    await press('Replace saved settings');
    expect(saveFeedbackAction).toHaveBeenNthCalledWith(2, 'c1', {
      enabled: true,
      withNames: true,
      questions: [{ kind: 'stars', text: 'Was it useful?', options: [] }],
      was: { enabled: true, withNames: false, questions: [WORDS] },
    });
  });

  it('recognizes the same settings after the first successful save lost its reply', async () => {
    const current = aSurvey({ questions: [STARS] });
    vi.mocked(saveFeedbackAction)
      .mockRejectedValueOnce(new Error('reply was lost'))
      .mockResolvedValueOnce({ ok: false, reason: 'The saved settings changed.', review: current });
    show(OFF);
    ask();
    await press('Save');
    expect(screen.getByText(/may not have been saved/)).toBeTruthy();
    await press('Save');

    expect(screen.getByText('Saved settings match your edits.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Review saved settings' })).toBeNull();
    expect(saveFeedbackAction).toHaveBeenCalledTimes(2);
    write(1, 'Any suggestions?');
    await press('Save');
    expect(saveFeedbackAction).toHaveBeenNthCalledWith(3, 'c1', {
      enabled: true,
      withNames: false,
      questions: [{ ...STARS, text: 'Any suggestions?' }],
      was: { enabled: true, withNames: false, questions: [STARS] },
    });
  });

  it('checks the latest settings again when the first read was unavailable', async () => {
    vi.mocked(saveFeedbackAction).mockResolvedValueOnce({
      ok: false,
      reason: 'The saved settings changed.',
      review: null,
    });
    vi.mocked(readFeedbackAction).mockResolvedValueOnce(aSurvey({ questions: [WORDS] }));
    show(aSurvey({ questions: [STARS] }));
    write(1, 'Was it useful?');
    await press('Save');
    await press('Check saved settings');
    await press('Review saved settings');
    expect(screen.getByText(WORDS.text)).toBeTruthy();
    expect(screen.getByDisplayValue('Was it useful?')).toBeTruthy();
    expect(saveFeedbackAction).toHaveBeenCalledTimes(1);
  });
});
