import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { renderInTheme } from '../../../../test/render';
import { CHOICE, STARS, WORDS } from '../../../../test/survey';
import { readSurvey, sendSurvey, skipSurvey } from '../../_client/survey';
import { SurveyCard } from '../SurveyCard';

vi.mock('../../_client/survey', () => ({
  readSurvey: vi.fn(),
  sendSurvey: vi.fn(),
  skipSurvey: vi.fn(),
}));

const NOTHING = { ok: true, data: { survey: null } } as const;
const asked = (withNames = false, questions = [STARS, CHOICE, WORDS]) =>
  ({ ok: true, data: { survey: { withNames, questions } } }) as const;
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

const show = (isDone = true) =>
  act(async () => renderInTheme(<SurveyCard courseId={COURSE_ID} isDone={isDone} />));
const card = () => screen.queryByRole('region', { name: 'How was this course?' });
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const alert = () => screen.getByText(/nothing was sent|Not sent|Answer a question/).textContent;

beforeEach(() => {
  vi.mocked(readSurvey).mockReset().mockResolvedValue(asked());
  vi.mocked(sendSurvey).mockReset().mockResolvedValue(NOTHING);
  vi.mocked(skipSurvey).mockReset().mockResolvedValue(NOTHING);
});
afterEach(cleanup);

describe('what is asked after a course', () => {
  it('is not even read before the course is completed', async () => {
    await show(false);
    expect(readSurvey).not.toHaveBeenCalled();
    expect(card()).toBeNull();
  });

  it.each([
    ['nothing is asked', NOTHING],
    ['it cannot be read', refused('offline', 0)],
  ])('is not there when %s', async (_when, answer) => {
    vi.mocked(readSurvey).mockResolvedValue(answer);
    await show();
    expect(card()).toBeNull();
  });

  it('says whether answers have a name, before anything is sent', async () => {
    await show();
    expect(screen.getByText('Your answers are shown without your name.')).toBeTruthy();
    cleanup();
    vi.mocked(readSurvey).mockResolvedValue(asked(true));
    await show();
    expect(screen.getByText('Your answers are shown with your name.')).toBeTruthy();
  });

  it('sends only what was answered, and closes with the focus on a thank you', async () => {
    await show();
    choose('4 stars');
    choose('Just right');
    fireEvent.change(screen.getByLabelText(WORDS.text), { target: { value: '   ' } });
    await press('Send');
    expect(sendSurvey).toHaveBeenCalledWith(COURSE_ID, {
      withNames: false,
      answers: [
        { questionId: STARS.id, stars: 4 },
        { questionId: CHOICE.id, optionId: CHOICE.options[1]!.id },
      ],
    });
    expect(card()).toBeNull();
    expect(document.activeElement?.textContent).toBe('Thank you.');
  });

  it('asks for one answer before it sends', async () => {
    await show();
    await press('Send');
    expect(alert()).toBe('Answer a question first, or skip.');
    expect(sendSurvey).not.toHaveBeenCalled();
  });

  it('is skipped for good', async () => {
    await show();
    await press('Skip');
    expect(skipSurvey).toHaveBeenCalledWith(COURSE_ID);
    expect(card()).toBeNull();
    expect(document.activeElement?.textContent).toBe('Skipped.');
  });
});

describe('while the server has not answered', () => {
  it.each([
    ['Send', sendSurvey, 'Thank you.'],
    ['Skip', skipSurvey, 'Skipped.'],
  ] as const)(
    'keeps focus where the learner moved after pressing %s',
    async (action, call, text) => {
      let answer: (result: typeof NOTHING) => void = () => undefined;
      vi.mocked(call).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      await act(async () =>
        renderInTheme(
          <>
            <button type="button">Announcement</button>
            <SurveyCard courseId={COURSE_ID} isDone />
          </>,
        ),
      );
      choose('4 stars');
      screen.getByRole('button', { name: action }).focus();
      await press(action);
      expect(call).toHaveBeenCalledTimes(1);
      const news = screen.getByRole('button', { name: 'Announcement' });
      news.focus();
      await act(async () => answer(NOTHING));
      expect(screen.getByText(text)).toBeTruthy();
      expect(document.activeElement).toBe(news);
    },
  );

  /** What is off: every field, and the button that was not pressed. */
  const isOff = (one: Element) =>
    one.matches(':disabled') || one.getAttribute('aria-disabled') === 'true';
  const fields = () => [...screen.getAllByRole('radio'), ...screen.getAllByRole('textbox')];

  it('nothing can be changed or sent again', async () => {
    let answer: (sent: ReturnType<typeof refused>) => void = () => undefined;
    vi.mocked(sendSurvey).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await show();
    choose('4 stars');
    await press('Send');
    expect(fields().filter((one) => !isOff(one))).toEqual([]);
    expect(isOff(screen.getByRole('button', { name: 'Skip' }))).toBe(true);
    choose('Just right');
    await press('Send');
    expect(sendSurvey).toHaveBeenCalledTimes(1);
    await act(async () => answer(refused('internal', 500)));
    expect(fields().filter(isOff)).toEqual([]);
    expect(screen.getByRole('radio', { name: 'Just right', checked: false })).toBeTruthy();
    expect(screen.getByRole('radio', { name: '4 stars', checked: true })).toBeTruthy();
  });

  it('it does not say that it was skipped', async () => {
    let answer: (skipped: typeof NOTHING) => void = () => undefined;
    vi.mocked(skipSurvey).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await show();
    await press('Skip');
    expect(screen.queryByText('Skipped.')).toBeNull();
    expect(fields().filter((one) => !isOff(one))).toEqual([]);
    await act(async () => answer(NOTHING));
    expect(screen.getByText('Skipped.')).toBeTruthy();
  });
});

describe('a skip that was not taken', () => {
  it('can be tried again', async () => {
    vi.mocked(skipSurvey).mockResolvedValueOnce(refused('offline', 0));
    await show();
    choose('4 stars');
    await press('Skip');
    expect(alert()).toBe('Not sent. Try again.');
    expect(screen.queryByText('Skipped.')).toBeNull();
    expect(screen.getByRole('radio', { name: '4 stars', checked: true })).toBeTruthy();
    await press('Skip');
    expect(screen.getByText('Skipped.')).toBeTruthy();
  });

  it('closes the card when the course stopped asking', async () => {
    vi.mocked(skipSurvey).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    vi.mocked(readSurvey).mockResolvedValue(NOTHING);
    await press('Skip');
    expect(card()).toBeNull();
  });
});

describe('answers that were not taken', () => {
  it('keeps unchanged answers but asks again about edited questions and choices', async () => {
    const review = 'a'.repeat(64);
    const freshReview = 'b'.repeat(64);
    const shown = asked().data.survey;
    vi.mocked(readSurvey).mockResolvedValue({ ok: true, data: { survey: { ...shown, review } } });
    vi.mocked(sendSurvey).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    choose('5 stars');
    choose('Just right');
    fireEvent.change(screen.getByLabelText(WORDS.text), { target: { value: 'More examples' } });

    const options = [CHOICE.options[0]!, { ...CHOICE.options[1]!, text: 'Much too fast' }];
    const questions = [{ ...STARS, text: 'How difficult was it?' }, { ...CHOICE, options }, WORDS];
    vi.mocked(readSurvey).mockResolvedValue({
      ok: true,
      data: { survey: { ...shown, questions, review: freshReview } },
    });
    await press('Send');

    expect(vi.mocked(sendSurvey).mock.calls[0]?.[1]).toMatchObject({ review });
    expect(alert()).toContain('nothing was sent');
    expect(screen.getByRole('radio', { name: '5 stars', checked: false })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Much too fast', checked: false })).toBeTruthy();
    expect(screen.getByDisplayValue('More examples')).toBeTruthy();
    expect(sendSurvey).toHaveBeenCalledTimes(1);
    await press('Send');
    expect(sendSurvey).toHaveBeenLastCalledWith(COURSE_ID, {
      withNames: false,
      review: freshReview,
      answers: [{ questionId: WORDS.id, text: 'More examples' }],
    });
  });

  it('are kept, to send again', async () => {
    vi.mocked(sendSurvey).mockResolvedValueOnce(refused('internal', 500));
    await show();
    choose('5 stars');
    await press('Send');
    expect(alert()).toBe('Not sent. Try again.');
    await press('Send');
    expect(sendSurvey).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Thank you.')).toBeTruthy();
  });

  it('are asked for again when the choice about names changed meanwhile', async () => {
    vi.mocked(sendSurvey).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    choose('5 stars');
    vi.mocked(readSurvey).mockResolvedValue(asked(true, [STARS]));
    await press('Send');
    expect(alert()).toContain('The feedback form changed, so nothing was sent.');
    expect(screen.getByText('Your answers are shown with your name.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '5 stars', checked: true })).toBeTruthy();
    expect(sendSurvey).toHaveBeenCalledTimes(1);
    await press('Send');
    expect(sendSurvey).toHaveBeenLastCalledWith(COURSE_ID, {
      withNames: true,
      answers: [{ questionId: STARS.id, stars: 5 }],
    });
  });

  it('are asked for no more when the course stopped asking', async () => {
    vi.mocked(sendSurvey).mockResolvedValueOnce(refused('conflict', 409));
    await show();
    choose('1 star');
    vi.mocked(readSurvey).mockResolvedValue(NOTHING);
    await press('Send');
    expect(card()).toBeNull();
  });
});
