// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { aWaitingChange } from '../../../../../../test/waiting-changes';
import { loadWaitingChanges } from '../../../../../_api/waiting-changes';
import { loadWaiting } from '../load';

vi.mock('../../../../../_api/waiting-changes', () => ({ loadWaitingChanges: vi.fn() }));
beforeEach(() => vi.mocked(loadWaitingChanges).mockReset());

const live = { id: COURSE_ID };
type Answer = Awaited<ReturnType<typeof loadWaitingChanges>>;
const answer = (given: Answer) => vi.mocked(loadWaitingChanges).mockResolvedValue(given);

describe('what waits in a course', () => {
  it('is what the LMS says of it', async () => {
    const changes = [aWaitingChange()];
    answer({ ok: true, data: { changes } });
    expect(await loadWaiting(live)).toEqual(changes);
    expect(loadWaitingChanges).toHaveBeenCalledWith(COURSE_ID);
  });

  it('is nothing in an LMS from before this, and unread when it did not answer', async () => {
    answer({ ok: false, kind: 'not_found' });
    expect(await loadWaiting(live)).toEqual([]);
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await loadWaiting(live)).toBe('unread');
  });
});
