import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../test/me';
import { renderInTheme } from '../../../../../test/render';
import { loadMe, type Me } from '../../../../_api/me';
import { fetchPackagesStatus } from '../../../../_api/packages-status';
import { useLibraryTakesPackages, useTakesPackages } from '../_package/PackagesStatus';
import CoursesLayout from '../layout';

vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../_api/packages-status', () => ({ fetchPackagesStatus: vi.fn() }));

const status = vi.mocked(fetchPackagesStatus);
const Told = () => (
  <>
    <p>{useTakesPackages() ? 'offered' : 'left out'}</p>
    <p>{useLibraryTakesPackages() ? 'library too' : 'not in the library'}</p>
  </>
);

async function open(me: Me): Promise<void> {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  renderInTheme(await CoursesLayout({ children: <Told /> }));
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('what the course pages know about packages', () => {
  it.each([
    ['takes them', { ok: true, data: { configured: true } }, 'offered'],
    ['does not take them', { ok: true, data: { configured: false } }, 'left out'],
    ['cannot be asked', { ok: false, kind: 'unavailable', reason: 'network' }, 'offered'],
  ] as const)('follows an install that %s', async (_name, answer, said) => {
    status.mockResolvedValue(answer);
    await open(personWith('author'));
    expect(screen.getByText(said)).toBeTruthy();
  });

  it.each([
    ['says so', { ok: true, data: { configured: true, library: true } }, 'library too'],
    ['keeps none', { ok: true, data: { configured: true, library: false } }, 'not in the library'],
    ['is of an earlier version', { ok: true, data: { configured: true } }, 'not in the library'],
    [
      'cannot be asked',
      { ok: false, kind: 'unavailable', reason: 'network' },
      'not in the library',
    ],
  ] as const)('offers the library a package only if the server %s', async (_name, answer, said) => {
    status.mockResolvedValue(answer);
    await open(personWith('author'));
    expect(screen.getByText(said)).toBeTruthy();
  });

  it('is not asked for a person who may not make courses', async () => {
    await open(personWith('auditor'));
    expect(status).not.toHaveBeenCalled();
    expect(screen.getByText('offered')).toBeTruthy();
  });
});
