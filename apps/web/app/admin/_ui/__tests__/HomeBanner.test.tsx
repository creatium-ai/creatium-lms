import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { changePictureAction } from '../../(shell)/brand/_screen/actions';
import { COPY } from '../../(shell)/brand/_screen/copy';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { whyNot } from '../../(shell)/brand/_screen/why-not';
import { HomeBanner, type HomeBannerProps } from '../HomeBanner';

vi.mock('../../(shell)/brand/_screen/actions', () => ({ changePictureAction: vi.fn() }));
vi.mock('../../(shell)/brand/_screen/shrink', () => ({ shrinkFor: vi.fn() }));
vi.mock('../../(shell)/brand/_screen/why-not', () => ({ whyNot: vi.fn() }));

const OWN = '/learner-api/me/admin-home?v=1';
const BODY = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const show = (props: Partial<HomeBannerProps> = {}) =>
  renderInTheme(<HomeBanner title="Good morning, Ria" lead="Hello" action={null} {...props} />);
const photo = () => document.querySelector('[data-home-banner]')?.getAttribute('style');
const choose = () =>
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files: [new File(['x'], 'office.png', { type: 'image/png' })] },
  });

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it('shows the company’s picture, and no button to someone who may not change it', () => {
  show({ photo: OWN });
  expect(photo()).toContain(OWN);
  expect(screen.queryByRole('button')).toBeNull();
});

it('has a button on the picture that opens the phone code', async () => {
  show({ phoneCode: <svg role="img" /> });
  const banner = document.querySelector('[data-home-banner]');
  expect(banner?.contains(screen.getByRole('button', { name: 'Mobile app' }))).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Mobile app' }));
  const dialog = await screen.findByRole('dialog', { name: 'On your phone' });
  expect(dialog.querySelector('svg[role=img]')).not.toBeNull();
});

it('saves a chosen picture and shows it at once', async () => {
  vi.mocked(shrinkFor).mockResolvedValue(BODY);
  vi.mocked(changePictureAction).mockResolvedValue({
    kind: 'done',
    brand: {
      name: null,
      look: null,
      logo: null,
      icon: null,
      background: null,
      signIn: null,
      theme: null,
      adminHome: OWN,
    },
  });
  show({ canChange: true });
  expect(photo()).not.toContain('learner-api');
  expect(screen.getByRole('button', { name: 'Change picture' })).toBeTruthy();
  choose();
  await waitFor(() => expect(photo()).toContain(OWN));
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('adminHome', BODY);
});

it('says why a picture was not taken and keeps the one there is', async () => {
  vi.mocked(shrinkFor).mockResolvedValue(null);
  vi.mocked(whyNot).mockResolvedValue('tooLarge');
  show({ canChange: true, photo: OWN });
  choose();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(COPY.tooLarge));
  expect(photo()).toContain(OWN);
  expect(changePictureAction).not.toHaveBeenCalled();
});
