import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLookAction } from '../../(shell)/brand/_screen/actions';
import { UNSURE_MESSAGE } from '../../_ui/state-copy';
import { finishSetup, saveSetup } from '../actions';
import { COMPANY, DONE, followHistory, FRESH, heading, openWizard } from './kit';
import { PLAIN, press, radio, reload } from './kit';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
}));

/** An install that was never told the company's name, before and after setup is finished. */
const initial = { ...FRESH, slug: null, name: 'My organization' };
const finished = { ...DONE, slug: null, name: 'My organization' };
const INK = { mainColor: '#1D2424', accentColor: '#D9A73E' };
const NOT_YET = 'Your company name is not saved yet.';
const MAYBE_NOT = 'Your company name may not be saved yet.';
const KEEPS =
  'If you skip, your company name stays in this tab, and you can save it on the last page.';

const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Company name' });
const said = () => screen.queryByRole('alert')?.textContent ?? '';
const status = () =>
  screen
    .queryAllByRole('status')
    .map((one) => one.textContent)
    .join('');
const title = (words: string) => waitFor(() => expect(heading().textContent).toBe(words));

/** Types a name, and presses Continue while it cannot be saved. */
async function failToSave(): Promise<void> {
  vi.mocked(saveSetup).mockResolvedValueOnce({ kind: 'failed' });
  fireEvent.change(field(), { target: { value: 'Oak Hill' } });
  press('Continue');
  await waitFor(() => expect(said()).toContain('The name could not be saved.'));
}

async function skipToTheEnd(): Promise<void> {
  await title('Start with a course');
  press('Skip');
  press('Skip');
  await title('Your LMS is ready');
}

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: finished });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('says before Skip is pressed that the name is not lost by it', async () => {
  openWizard('', { initial });
  await failToSave();
  expect(said()).toContain(KEEPS);
});

it('names the color too when that was not saved either', async () => {
  openWizard('', { initial });
  fireEvent.click(radio('Black'));
  await failToSave();
  expect(said()).toContain('If you skip, your company name and color stay in this tab');
});

it('still has the name after Skip and Back, and after a reload', async () => {
  openWizard('', { initial });
  await failToSave();
  press('Skip');
  await title('Start with a course');
  press('Back');
  expect(field().value).toBe('Oak Hill');
  expect(said()).toBe('');
  reload({ initial });
  expect(field().value).toBe('Oak Hill');
});

it('saves the name on the last page, and the color with it', async () => {
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...PLAIN, look: INK } });
  openWizard('', { initial });
  fireEvent.click(radio('Black'));
  await failToSave();
  press('Skip');
  await skipToTheEnd();
  expect(status()).toContain('Your company name and color are not saved yet.');

  const setup = { ...finished, name: 'Oak Hill', version: 2 };
  vi.mocked(saveSetup).mockResolvedValue({ kind: 'saved', setup });
  press('Save again');
  await waitFor(() => expect(status()).toBe('Saved.'));
  expect(saveSetup).toHaveBeenLastCalledWith(COMPANY, {
    name: 'Oak Hill',
    previousName: 'My organization',
    version: finished.version,
    finish: false,
  });
  expect(changeLookAction).toHaveBeenCalledExactlyOnceWith(
    { mainColor: INK.mainColor },
    INK.accentColor,
  );
  expect(heading()).toBe(document.activeElement);
  // The tab is cleared just after the page is drawn, which a busy machine lets the test see.
  await waitFor(() => expect(Object.values({ ...sessionStorage })).toEqual([]));
});

it('says why when it fails again there, and can be tried once more', async () => {
  openWizard('', { initial });
  await failToSave();
  press('Skip');
  await skipToTheEnd();
  vi.mocked(saveSetup).mockResolvedValueOnce({ kind: 'failed' });
  press('Save again');
  await waitFor(() => expect(status()).toContain('The name could not be saved. Try again.'));
  expect(status()).toContain(NOT_YET);
  // There is no Skip on this page.
  expect(status()).not.toMatch(/skip/i);
});

it('says that the name may be saved when no answer came, and still keeps it on Skip', async () => {
  openWizard('', { initial });
  vi.mocked(saveSetup).mockRejectedValueOnce(new Error('private'));
  fireEvent.change(field(), { target: { value: 'Oak Hill' } });
  press('Continue');
  await waitFor(() => expect(said()).toBe(`${UNSURE_MESSAGE} ${KEEPS}`));
});

it('says on the last page that it may not be saved, only while that is not known', async () => {
  openWizard('', { initial });
  await failToSave();
  press('Skip');
  await skipToTheEnd();
  vi.mocked(saveSetup).mockResolvedValueOnce({ kind: 'unreachable' });
  press('Save again');
  await waitFor(() => expect(status()).toBe(`${MAYBE_NOT} ${UNSURE_MESSAGE}Save again`));
  vi.mocked(saveSetup).mockResolvedValueOnce({ kind: 'refused' });
  press('Save again');
  await waitFor(() => expect(status()).toContain(NOT_YET));
  expect(status()).not.toContain(MAYBE_NOT);
});

it('says that someone else changed the name, and has what was typed after a reload', async () => {
  openWizard('', { initial });
  vi.mocked(saveSetup).mockResolvedValueOnce({ kind: 'conflict' });
  fireEvent.change(field(), { target: { value: 'Oak Hill' } });
  press('Continue');
  await waitFor(() =>
    expect(said()).toContain('Someone else changed the name. Reload this page and try again.'),
  );
  expect(heading().textContent).toBe('Make it yours');

  const now = { ...initial, name: 'West School' };
  vi.mocked(saveSetup).mockResolvedValue({ kind: 'saved', setup: { ...now, name: 'Oak Hill' } });
  reload({ initial: now });
  expect(field().value).toBe('Oak Hill');
  press('Continue');
  await title('Start with a course');
  const body = { name: 'Oak Hill', previousName: 'West School', version: 0, finish: false };
  expect(saveSetup).toHaveBeenLastCalledWith(COMPANY, body);
});

describe('when someone else saved another name meanwhile', () => {
  const west = { ...finished, name: 'West School' };
  const conflict = async () => {
    vi.mocked(saveSetup).mockResolvedValueOnce({ kind: 'conflict' });
    press('Save again');
    await waitFor(() => expect(status()).toContain('Someone else changed the name. Reload'));
  };
  const lastSent = () => vi.mocked(saveSetup).mock.lastCall?.[1];

  beforeEach(async () => {
    openWizard('', { initial });
    await failToSave();
    press('Skip');
    vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: west });
    await skipToTheEnd();
  });

  it('tells which name it was typed for, and says that it changed', async () => {
    await conflict();
    expect(lastSent()).toMatchObject({ name: 'Oak Hill', previousName: 'My organization' });
    await conflict();
    expect(lastSent()).toMatchObject({ previousName: 'My organization' });
  });

  it('still knows it after a reload', async () => {
    reload({ initial: west });
    await conflict();
    expect(lastSent()).toMatchObject({ previousName: 'My organization' });
  });

  it('saves over it once the person was told and reloaded the page', async () => {
    await conflict();
    reload({ initial: west });
    vi.mocked(saveSetup).mockResolvedValue({ kind: 'saved', setup: { ...west, name: 'Oak Hill' } });
    press('Save again');
    await waitFor(() => expect(status()).toBe('Saved.'));
    expect(lastSent()).toMatchObject({ name: 'Oak Hill', previousName: 'West School' });
  });
});

it('still says it on the last page after a reload', async () => {
  openWizard('', { initial });
  await failToSave();
  press('Skip');
  await skipToTheEnd();
  reload({ initial: finished });
  expect(status()).toContain(NOT_YET);
});

it('keeps it the same way for the name of one more LMS', async () => {
  openWizard(`company&new=${COMPANY}`);
  await failToSave();
  expect(said()).toContain(KEEPS);
  press('Skip');
  await title('Make it yours');
  press('Skip');
  await skipToTheEnd();
  expect(status()).toContain(NOT_YET);
});

it.each(['Oak\tHill', ' '])('forgets a name that can never be saved: %j', async (name) => {
  openWizard('', { initial });
  await failToSave();
  fireEvent.change(field(), { target: { value: name } });
  press('Skip');
  await skipToTheEnd();
  expect(status()).toBe('');
});
