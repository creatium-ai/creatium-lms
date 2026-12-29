import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { changePictureAction } from '../../(shell)/brand/_screen/actions';
import type { BrandResult } from '../../(shell)/brand/_screen/change';
import { followHistory, heading, openWizard, PLAIN, press } from './kit';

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
vi.mock('../../(shell)/brand/_screen/why-not', () => ({ whyNot: vi.fn() }));

const LOGO = 'UklGRg==';
const PHOTO = 'UklGRh==';
const FIELDS = { logo: /^(Upload a|Change) logo$/, photo: /^Change.*learner home/ };

async function choose(which: keyof typeof FIELDS, data: string): Promise<void> {
  vi.mocked(shrinkFor).mockResolvedValueOnce({ contentType: 'image/webp', data });
  const file = new File(['x'], 'picture.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText(FIELDS[which], { selector: 'input' }), {
    target: { files: [file] },
  });
  await waitFor(() => expect(shows(data)).toBe(true));
}
const shows = (data: string) => document.body.innerHTML.includes(`base64,${data}`);
const inTab = () => Object.values({ ...sessionStorage }).join();
const said = () => screen.queryByRole('alert')?.textContent ?? '';
const worn = () => getComputedStyle(heading()).color;

/** A tab with room for this many characters. */
function withRoomFor(size: number): void {
  const items = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => items.delete(key),
    setItem: (key: string, value: string) => {
      if (value.length > size) {
        throw new DOMException('No room', 'QuotaExceededError');
      }
      items.set(key, value);
    },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function expectOnlySources() {
  const kept = JSON.parse(inTab());
  expect(kept).toMatchObject({
    look: null,
    lost: [],
    tried: false,
    sources: { saved: { logo: true } },
  });
  expect(kept.pictures).toEqual({});
}

export { choose, expectOnlySources, inTab, LOGO, PHOTO, said, shows, withRoomFor, worn };

type Read = Awaited<ReturnType<typeof shrinkFor>>;
export const LATER = { contentType: 'image/webp', data: PHOTO } as const;
export const sent = () => vi.mocked(changePictureAction).mock.calls;
export const isLive = (logo: string): BrandResult => ({ kind: 'done', brand: { ...PLAIN, logo } });

/** The first logo is on its way and the second is being read; the test ends each. */
export async function dropDuringSave() {
  const answers: ((result: BrandResult) => void)[] = [];
  vi.mocked(changePictureAction).mockImplementation(
    () => new Promise((resolve) => answers.push(resolve)),
  );
  openWizard();
  await choose('logo', LOGO);
  press('Continue');
  await waitFor(() => expect(answers).toHaveLength(1));
  let read: (body: Read) => void = () => undefined;
  vi.mocked(shrinkFor).mockReturnValueOnce(new Promise((resolve) => (read = resolve)));
  fireEvent.drop(screen.getByRole('button', { name: FIELDS.logo }), {
    dataTransfer: { files: [new File(['x'], 'other.png', { type: 'image/png' })] },
  });
  return {
    answer: (result: BrandResult) => act(async () => answers.shift()?.(result)),
    read: (body: Read) => act(async () => read(body)),
  };
}

/** Continue sends the second, once, and goes on. */
export async function savesTheSecond(answer: (result: BrandResult) => Promise<void>) {
  expect(heading().textContent).toBe('Make it yours');
  expect(shows(PHOTO)).toBe(true);
  expect([inTab().includes(PHOTO), inTab().includes(LOGO)]).toEqual([true, false]);
  press('Continue');
  await waitFor(() => expect(sent()).toHaveLength(2));
  expect(sent()[1]).toEqual(['logo', LATER]);
  await answer(isLive('/logo?v=2'));
  await waitFor(() => expect(heading().textContent).toBe('Start with a course'));
  expect(sent()).toHaveLength(2);
  expectOnlySources();
}
