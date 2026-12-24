// @vitest-environment node
import { permissionsOf, ROLES, type Permission } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMailStatus } from '../../../../../_api/invites';
import { fetchUnits } from '../../../../../_api/org-units';
import { mayOpenEmail } from '../../../../_guard/mail';
import { loadInviteSetup } from '../setup';

vi.mock('server-only', () => ({}));
vi.mock('../../../../../_api/invites', () => ({ fetchMailStatus: vi.fn() }));
vi.mock('../../../../_guard/mail', () => ({ mayOpenEmail: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({ fetchUnits: vi.fn() }));

const mail = vi.mocked(fetchMailStatus);
const units = vi.mocked(fetchUnits);
const UNIT = { id: '33333333-3333-4333-8333-000000000001' };
const viewer = (...permissions: Permission[]) => ({ id: 'me', permissions });
const FAILED = { ok: false, kind: 'unreadable' } as never;
const unitsAre = (items: unknown[]) =>
  units.mockResolvedValue({ ok: true, data: { items, nextCursor: null } } as never);
const mailIs = (configured: boolean) => mail.mockResolvedValue({ ok: true, data: { configured } });

beforeEach(() => {
  vi.resetAllMocks();
  unitsAre([UNIT]);
  mailIs(true);
});

describe('the roles an invite can carry', () => {
  it('is none for an admin who may not manage roles', async () => {
    expect((await loadInviteSetup(viewer('people.read', 'people.manage'))).roles).toEqual([]);
  });

  it('is every role that can be given for an admin who may do everything, narrowest first', async () => {
    const setup = await loadInviteSetup(viewer(...permissionsOf(ROLES)));
    expect(setup.roles).toEqual(['manager', 'author', 'admin']);
  });

  it('leaves out a role that allows more than the admin may do', async () => {
    const setup = await loadInviteSetup(viewer('roles.manage', ...permissionsOf(['author'])));
    expect(setup.roles).toEqual(['author']);
  });
});

describe('the teams', () => {
  it('asks for one unit only, to know whether there is any', async () => {
    await loadInviteSetup(viewer('people.manage'));
    expect(units).toHaveBeenCalledWith({ limit: 1 });
  });

  it.each([
    ['some', [UNIT]],
    ['none', []],
  ])('says "%s"', async (teams, items) => {
    unitsAre(items);
    expect((await loadInviteSetup(viewer('people.manage'))).teams).toBe(teams);
  });

  it('says it does not know when they could not be read, so nothing false is shown', async () => {
    units.mockResolvedValue(FAILED);
    expect((await loadInviteSetup(viewer('people.manage'))).teams).toBe('unknown');
  });
});

describe('where to set up mail', () => {
  it('is the Email page, for an admin this install lets change it', async () => {
    vi.mocked(mayOpenEmail).mockResolvedValue(true);
    const setup = await loadInviteSetup(viewer('people.manage', 'platform.manage'));
    expect(setup.mailPath).toBe('/admin/settings/email');
  });

  it('is left out for everyone else', async () => {
    vi.mocked(mayOpenEmail).mockResolvedValue(false);
    expect(await loadInviteSetup(viewer('people.manage'))).not.toHaveProperty('mailPath');
  });
});

describe('whether mail is set up', () => {
  it('is what the API says', async () => {
    mailIs(false);
    expect((await loadInviteSetup(viewer('people.manage'))).mailReady).toBe(false);
  });

  it('is taken as set up when it could not be read: no warning that may be false', async () => {
    mail.mockResolvedValue(FAILED);
    expect((await loadInviteSetup(viewer('people.manage'))).mailReady).toBe(true);
  });
});
