import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { finishSetup } from '../actions';
import { button, DONE, followHistory, FRESH, heading, openWizard } from './kit';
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
vi.mock('../../(shell)/brand/_screen/shrink', () => ({ shrinkFor: vi.fn() }));

const INK = { mainColor: '#1D2424', accentColor: '#D9A73E' };
const LOGO = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const NOT_YET = 'Your logo and color are not saved yet.';
const said = () => screen.getByRole('alert').textContent;
// The Copy button has one too.
const status = () =>
  screen
    .queryAllByRole('status')
    .map((one) => one.textContent)
    .join('');
const title = (words: string) => waitFor(() => expect(heading().textContent).toBe(words));
const worn = () => getComputedStyle(heading()).color;

/** Picks a color and a logo, and presses Continue while they cannot be saved. */
async function failToSave(kind: 'failed' | 'unreachable' = 'failed'): Promise<void> {
  vi.mocked(changeLookAction).mockResolvedValue({ kind });
  vi.mocked(shrinkFor).mockResolvedValueOnce(LOGO);
  fireEvent.click(radio('Black'));
  const file = new File(['x'], 'logo.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Upload a logo', { selector: 'input' }), {
    target: { files: [file] },
  });
  press('Continue');
  await waitFor(() => expect(said()).not.toBe(''));
}

/** From the course step to the last page. */
async function skipToTheEnd(): Promise<void> {
  await title('Start with a course');
  press('Skip');
  press('Skip');
  await title('Your LMS is ready');
}

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('says before Skip is pressed that nothing is lost by it', async () => {
  openWizard();
  await failToSave();
  expect(said()).toContain(
    'If you skip, your logo and color stay in this tab, and you can save them on the last page.',
  );
});

it('keeps what could not be saved after Skip, worn as before', async () => {
  openWizard();
  await failToSave();
  const ink = worn();
  press('Skip');
  await title('Start with a course');
  expect(worn()).toBe(ink);
  press('Back');
  expect(radio('Black').checked).toBe(true);
  expect(button('Change logo')).toBeTruthy();
});

it('offers to save it at the end, and says when that is done', async () => {
  openWizard();
  await failToSave();
  press('Skip');
  await skipToTheEnd();
  expect(status()).toContain(NOT_YET);

  const colored = { ...PLAIN, look: INK };
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: colored });
  vi.mocked(changePictureAction).mockResolvedValue({
    kind: 'done',
    brand: { ...colored, logo: '/brand/logo?v=1' },
  });
  press('Save again');
  await waitFor(() => expect(status()).toBe('Saved.'));
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', LOGO);
  // The button is gone, and the focus must be somewhere.
  expect(heading()).toBe(document.activeElement);
});

it('says that they may not be saved when no answer came, and that they are not after a no', async () => {
  openWizard();
  await failToSave('unreachable');
  press('Skip');
  await skipToTheEnd();
  expect(status()).toContain('Your logo and color may not be saved yet.');
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'failed' });
  press('Save again');
  await waitFor(() => expect(status()).toContain(NOT_YET));
});

it('says why when it fails again, and can be tried once more', async () => {
  openWizard();
  await failToSave();
  press('Skip');
  await skipToTheEnd();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'signed_out' });
  press('Save again');
  await waitFor(() => expect(status()).toContain('You are signed out.'));
  expect(status()).toContain(NOT_YET);
  expect(button('Save again').disabled).toBe(false);
});

it('still has it on the last page after a reload', async () => {
  openWizard();
  await failToSave();
  press('Skip');
  await title('Start with a course');
  reload();
  press('Skip');
  press('Skip');
  await title('Your LMS is ready');
  reload({ initial: { ...FRESH, ...DONE } });
  expect(status()).toContain(NOT_YET);
});

it('names on the last page what a reload took away', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((_key, value) => {
    if (value.includes(LOGO.data)) {
      throw new DOMException('No room', 'QuotaExceededError');
    }
    kept = value;
  });
  const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => kept);
  let kept: string | null = null;
  openWizard();
  await failToSave();
  reload();
  press('Skip');
  await skipToTheEnd();
  expect(status()).toContain('Your color is not saved yet.');
  expect(status()).toContain('Your logo could not be kept in this tab.');
  expect([setItem, getItem].every((spy) => spy.mock.calls.length > 0)).toBe(true);
});

it('says nothing on the last page when all is saved or was only tried', async () => {
  openWizard();
  fireEvent.click(radio('Black'));
  press('Skip');
  await skipToTheEnd();
  expect(status()).toBe('');
  // Beside the one of the Copy button. It is there before it has words, so they are read out.
  expect(screen.getAllByRole('status')).toHaveLength(2);
});
