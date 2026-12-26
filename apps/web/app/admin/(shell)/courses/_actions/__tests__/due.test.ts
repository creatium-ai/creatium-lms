import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeOwnDue } from '../../../../../_api/courses';
import { changeRuleDue } from '../../../../../_api/enrolment-rules';
import { setOwnDue, setRuleDue } from '../due';

vi.mock('../../../../../_api/courses', () => ({ changeOwnDue: vi.fn() }));
vi.mock('../../../../../_api/enrolment-rules', () => ({ changeRuleDue: vi.fn() }));

const COURSE = '11111111-1111-4111-8111-111111111111';
const PERSON = '22222222-2222-4222-8222-222222222222';
const RULE = '33333333-3333-4333-8333-333333333333';
const DUE = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' } as const;
const NONE = { kind: 'none' } as const;

const send = vi.mocked(changeOwnDue);
const refusedWith = (paths?: string[]) =>
  send.mockResolvedValue({ ok: false, kind: 'conflict', ...(paths ? { paths } : {}) } as never);

beforeEach(() => {
  send.mockReset();
});

describe('another due date for one person', () => {
  it('goes with the one the sender saw', async () => {
    send.mockResolvedValue({ ok: true, data: {} } as never);
    expect(await setOwnDue(COURSE, PERSON, DUE, NONE)).toEqual({ kind: 'done' });
    expect(send).toHaveBeenCalledWith(COURSE, PERSON, DUE, NONE);
  });

  it('says when it was changed meanwhile, apart from every other refusal', async () => {
    refusedWith(['body.dueWas']);
    expect(await setOwnDue(COURSE, PERSON, DUE, NONE)).toEqual({ kind: 'moved' });
    refusedWith();
    expect(await setOwnDue(COURSE, PERSON, DUE, NONE)).toEqual({ kind: 'conflict' });
  });

  it('is not sent without a due date that was seen', async () => {
    for (const was of [undefined, null, 'none', { kind: 'relative', days: 3 }]) {
      expect(await setOwnDue(COURSE, PERSON, DUE, was)).toEqual({
        kind: 'failed',
        requestId: null,
      });
    }
    expect(send).not.toHaveBeenCalled();
  });
});

describe('another due date for a group or team', () => {
  const sendRule = vi.mocked(changeRuleDue);
  const DAYS = { kind: 'relative', days: 14 } as const;

  beforeEach(() => {
    sendRule.mockReset();
  });

  it('goes with the one the sender saw, which can be a number of days', async () => {
    sendRule.mockResolvedValue({ ok: true, data: {} } as never);
    expect(await setRuleDue(COURSE, RULE, DUE, DAYS)).toEqual({ kind: 'done' });
    expect(sendRule).toHaveBeenCalledWith(COURSE, RULE, DUE, DAYS);
  });

  it('says when it was changed meanwhile', async () => {
    sendRule.mockResolvedValue({ ok: false, kind: 'conflict', paths: ['body.dueWas'] } as never);
    expect(await setRuleDue(COURSE, RULE, DUE, NONE)).toEqual({ kind: 'moved' });
  });

  it('is not sent without a due date that was seen', async () => {
    const answer = await setRuleDue(COURSE, RULE, DUE, undefined);
    expect(answer).toEqual({ kind: 'failed', requestId: null });
    expect(sendRule).not.toHaveBeenCalled();
  });
});
