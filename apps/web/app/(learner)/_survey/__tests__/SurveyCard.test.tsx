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

describe('answers that were not taken', () => {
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
    expect(alert()).toContain('nothing was sent');
    expect(screen.getByText('Your answers are shown with your name.')).toBeTruthy();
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
