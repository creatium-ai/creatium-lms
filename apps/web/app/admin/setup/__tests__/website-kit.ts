import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { finishSetup } from '../actions';
import { DONE, followHistory, heading, PLAIN, press } from './kit';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  finishSetup: vi.fn(),
  saveSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/shrink', () => ({ shrinkFor: vi.fn() }));
vi.mock('../../(shell)/brand/_screen/website', () => ({
  suggestBrand: vi.fn(),
  suggestPictures: vi.fn(),
}));

const logo = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const icon = { ...logo, data: 'YWJj' };
const photo = { ...logo, width: 800, height: 600 };
const pictures = { kind: 'ready' as const, value: { logos: [logo], icon, photos: [photo] } };
const look = { mainColor: '#123456', accentColor: '#DD8034' };
const colors = {
  main: look.mainColor,
  second: look.accentColor,
  accent: null,
  page: null,
  card: null,
  text: null,
};
export const site = { colors, strongest: [], headingFont: null, bodyFont: null, corners: null };
const live = { ...PLAIN, look, logo: '/logo', icon: '/icon' };
const key = 'open-lms.setup-brand.v1';
const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Company website' });
const type = () => fireEvent.change(field(), { target: { value: 'sample.example' } });
const read = () => {
  type();
  press('Get my brand');
};
const result = async () => {
  await screen.findByRole('button', { name: 'Get my brand' });
  expect(field().value).toBe('sample.example');
};
const content = () => waitFor(() => expect(heading().textContent).toBe('Start with a course'));

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: site } });
  vi.mocked(suggestPictures).mockResolvedValue(pictures);
  vi.mocked(shrinkFor).mockImplementation(async (kind) => (kind === 'icon' ? icon : logo));
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...PLAIN, look } });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'done', brand: live });
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

export { logo, icon, pictures, look, live, key, field, read, result, content };
