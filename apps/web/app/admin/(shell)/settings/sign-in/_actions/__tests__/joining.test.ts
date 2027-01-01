// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerJoin, saveJoining } from '../joining';

const api = vi.hoisted(() => ({
  saveRegistration: vi.fn(),
  approveJoin: vi.fn(),
  declineJoin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../../../../../../_api/company-registration', () => api);
vi.mock('next/cache', () => ({ revalidatePath: api.revalidatePath }));

const ID = '11111111-1111-4111-8111-111111111101';
const BODY = { enabled: true, needsApproval: false, domains: ['school.example'], revision: 1 };
const ok = <T>(data: T) => ({ ok: true, data });
const no = (kind: string, more: object = {}) => ({ ok: false, kind, ...more });
const refused = (reason: string) => ({ kind: 'refused', reason, requestId: null });
const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  info.mockClear();
});

describe('saving who may join', () => {
  it('shows the page fresh, and logs no domain', async () => {
    api.saveRegistration.mockResolvedValue(ok({ ...BODY, revision: 2, blocked: null }));
    expect(await saveJoining(BODY)).toEqual({ kind: 'saved' });
    expect(api.revalidatePath).toHaveBeenCalled();
    expect(JSON.stringify(info.mock.calls)).not.toContain('school.example');
  });

  it('sends no public mail service', async () => {
    expect(await saveJoining({ ...BODY, domains: ['gmail.com'] })).toEqual({ kind: 'invalid' });
    expect(api.saveRegistration).not.toHaveBeenCalled();
  });

  it('tells an older page from a setting that cannot be on', async () => {
    api.saveRegistration.mockResolvedValue(no('conflict', { paths: ['body.revision'] }));
    expect(await saveJoining(BODY)).toEqual(refused('joining_changed'));
    api.saveRegistration.mockResolvedValue(no('conflict', { paths: ['blocked'] }));
    expect(await saveJoining(BODY)).toEqual(refused('joining_blocked'));
  });
});

describe('answering somebody who waits', () => {
  it('approves and declines by id', async () => {
    api.approveJoin.mockResolvedValue(ok({ mail: 'sent' }));
    expect(await answerJoin(ID, true)).toEqual({ kind: 'approved', mail: 'sent' });
    api.declineJoin.mockResolvedValue(ok(null));
    expect(await answerJoin(ID, false)).toEqual({ kind: 'declined' });
    expect([api.approveJoin.mock.calls, api.declineJoin.mock.calls]).toEqual([[[ID]], [[ID]]]);
  });

  it('says when another admin was first, or no place is left', async () => {
    api.approveJoin.mockResolvedValue(no('not_found'));
    expect(await answerJoin(ID, true)).toEqual(refused('gone'));
    const companyLimit = { kind: 'company_limit', message: 'full' };
    api.approveJoin.mockResolvedValue(no('conflict', { companyLimit }));
    expect(await answerJoin(ID, true)).toEqual(refused('no_places'));
    expect(await answerJoin('..', true)).toEqual(refused('failed'));
  });
});
