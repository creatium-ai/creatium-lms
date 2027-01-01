// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../../../test/me';
import { aPerson, held } from '../../../../../../test/people';
import { loadMe } from '../../../../../_api/me';
import { fetchPerson } from '../../../../../_api/people';
import { reviewAdmin } from '../admin-review';

vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPerson: vi.fn() }));

const viewer = personWith('admin');
const person = aPerson({ roles: [held('admin', 'manual', 'scim')] });
const pair = { admin: '11111111-1111-4111-8111-111111111107', itAdmin: null };
const read = vi.mocked(fetchPerson);
const me = vi.mocked(loadMe);
const review = () => reviewAdmin(person.id, viewer.id);

beforeEach(() => {
  read.mockReset();
  me.mockResolvedValue(signedInAs('admin'));
});

it('reads one scoped detail and returns only the confirmation and its fresh grants', async () => {
  read.mockResolvedValue({ ok: true, data: { ...person, adminGrantReview: pair } });
  const answer = await review();
  expect(read).toHaveBeenCalledExactlyOnceWith(person.id, undefined, true);
  expect(answer).toEqual({
    kind: 'ready',
    pair,
    question: {
      title: 'Take the Admin role from Farid Haddad?',
      message: expect.stringContaining('will not take it away'),
      confirm: 'Remove role',
    },
  });
});

it('never reads details when viewer identity or role management access changed', async () => {
  expect(await reviewAdmin(person.id, 'other viewer')).toEqual({ kind: 'blocked' });
  me.mockResolvedValue(signedInAs('manager'));
  expect(await review()).toEqual({ kind: 'blocked' });
  expect(read).not.toHaveBeenCalled();
});

it('distinguishes unavailable metadata, removal by another administrator and synced-only access', async () => {
  read.mockResolvedValueOnce({ ok: true, data: person });
  expect(await review()).toEqual({ kind: 'unavailable' });
  read.mockResolvedValueOnce({ ok: false, kind: 'not_found' });
  expect(await review()).toEqual({ kind: 'gone' });
  read.mockResolvedValueOnce({
    ok: true,
    data: {
      ...person,
      roles: [held('admin', 'scim')],
      adminGrantReview: { admin: null, itAdmin: null },
    },
  });
  expect(await review()).toEqual({ kind: 'blocked' });
});
