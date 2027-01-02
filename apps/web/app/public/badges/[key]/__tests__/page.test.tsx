import type { PublicBadge } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { readPublicBadge } from '../../../../_api/public-badge';
import Missing from '../not-found';
import PublicBadgePage, { dynamic, generateMetadata } from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../_api/public-badge', () => ({ readPublicBadge: vi.fn() }));

const KEY = 'Ab-_'.repeat(10) + 'xyz';
const VERSION = '11111111-1111-4111-8111-111111111111';
const LOOK = { mainColor: '#7A1F3D', accentColor: '#2F6FB0' };
const BADGE: PublicBadge = {
  ...{ name: 'First aid', about: 'Finished the training.', shape: 'shield' },
  ...{ person: 'Riya Kept', company: 'Harbor Training', look: null, logo: null },
  givenOn: '2026-12-31',
};
const ROBOTS = { index: false, follow: false, noarchive: true };
const props = { params: Promise.resolve({ key: KEY }) };
const answer = (data: PublicBadge) =>
  vi.mocked(readPublicBadge).mockResolvedValue({ ok: true, data });
const refuse = (status: number) =>
  vi
    .mocked(readPublicBadge)
    .mockResolvedValue({ ok: false, failure: { code: 'unexpected', status, requestId: null } });
const draw = async () => renderInTheme(await PublicBadgePage(props));
const words = () => screen.getByRole('main').textContent;

beforeEach(() => resetNavigation());
afterEach(cleanup);

describe('the public page of a badge', () => {
  it('says what it is, what it is for, who has it, and who gave it when', async () => {
    answer(BADGE);
    const { container } = await draw();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First aid');
    expect(words()).toBe(
      'First aidFinished the training.Riya KeptGiven by Harbor Training on Dec 31, 2026',
    );
    expect(container.querySelector('[data-shape="shield"]')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(await generateMetadata(props)).toEqual({ title: 'First aid', robots: ROBOTS });
  });

  it('has the logo and the colors of the company', async () => {
    answer({ ...BADGE, look: LOOK, logo: { version: VERSION } });
    const { container } = await draw();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      `/learner-api/public-badges/${KEY}/logo?v=${VERSION}`,
    );
    const shape = container.querySelector('[data-shape="shield"] path');
    expect(shape?.getAttribute('fill')).toBe(LOOK.mainColor);
  });

  it('leaves out a company that has no name yet', async () => {
    answer({ ...BADGE, company: null });
    await draw();
    expect(words()).toContain('Given on Dec 31, 2026');
    expect(words()).not.toContain('by');
  });

  it('says nothing more than "Not found" once it is off', async () => {
    refuse(404);
    await expect(PublicBadgePage(props)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(navigation.notFound).toHaveBeenCalledTimes(1);
    renderInTheme(<Missing />);
    expect(words()).toBe('Not found');
    expect(await generateMetadata(props)).toEqual({ title: 'Not found', robots: ROBOTS });
  });

  it.each([0, 429, 500])('asks to come back later after an answer of %d', async (status) => {
    refuse(status);
    await draw();
    expect(words()).toContain('Try again in a few minutes.');
    expect(navigation.notFound).not.toHaveBeenCalled();
    expect((await generateMetadata(props)).robots).toEqual(ROBOTS);
  });

  it('is made anew for each visit, so that it is gone at once', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});
