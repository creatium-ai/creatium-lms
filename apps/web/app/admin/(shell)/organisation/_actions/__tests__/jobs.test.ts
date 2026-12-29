import { afterEach, expect, it, vi } from 'vitest';
import { callAdminApi } from '../../../../../_api/admin-call';
import { jobPage, personJob } from '../jobs';

vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
afterEach(() => {
  vi.clearAllMocks();
});
const id = crypto.randomUUID();

it('forwards each cursor to the correct list', async () => {
  await jobPage(id, { cursor: 'people' });
  expect(callAdminApi).toHaveBeenLastCalledWith(
    expect.objectContaining({
      path: '/job-roles/' + id + '?cursor=people',
    }),
  );
  await jobPage(id, { targetCursor: 'targets' });
  expect(callAdminApi).toHaveBeenLastCalledWith(
    expect.objectContaining({
      path: '/job-roles/' + id + '?targetCursor=targets',
    }),
  );
  await personJob(id, 'skills');
  expect(callAdminApi).toHaveBeenLastCalledWith(
    expect.objectContaining({
      path: '/people/' + id + '/job-title?cursor=skills',
    }),
  );
});

it('rejects invalid cursors before sending a request', async () => {
  for (const field of ['cursor', 'targetCursor']) {
    expect(await jobPage(id, { [field]: '' })).toMatchObject({
      ok: false,
      paths: ['query.' + field],
    });
  }
  expect(await personJob(id, 'x'.repeat(4097))).toMatchObject({
    ok: false,
    paths: ['query.cursor'],
  });
  expect(callAdminApi).not.toHaveBeenCalled();
});
