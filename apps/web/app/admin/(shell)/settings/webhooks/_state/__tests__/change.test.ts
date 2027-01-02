// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callApi, type FailureCode } from '../../../../../../_api/call';
import {
  addWebhookAction,
  changeWebhookAction,
  removeWebhookAction,
  renewSecretAction,
  testWebhookAction,
} from '../../_actions';
import { ADD } from '../../_copy';
import { loadWebhooks } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/call', () => ({ callApi: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const URL_GIVEN = 'https://hooks.example.test/lms';
const EVENTS = ['course.completed'];
const HOOK = {
  id: ID,
  url: URL_GIVEN,
  events: EVENTS,
  createdAt: '2026-12-31T08:00:00.000Z',
  revision: 3,
};
const api = vi.mocked(callApi);
const fails = (code: FailureCode, status: number, ...paths: string[]) =>
  api.mockResolvedValue({ ok: false, failure: { code, status, requestId: null, paths } });
const sent = () => api.mock.calls.map(([{ method, path, body }]) => [method, path, body]);

beforeEach(() => vi.resetAllMocks());

describe('a change to the webhooks', () => {
  it('goes to its own place, and the page is read again', async () => {
    api.mockResolvedValue({ ok: true, data: { ...HOOK, secret: 'whsec_made_up' } });
    const added = await addWebhookAction({ url: ` ${URL_GIVEN} `, events: EVENTS });
    expect(added).toEqual({ kind: 'added', secret: 'whsec_made_up' });
    await changeWebhookAction(ID, { events: EVENTS, revision: 3 });
    const renewed = await renewSecretAction(ID, { revision: 4 });
    expect(renewed).toEqual({ kind: 'renewed', secret: 'whsec_made_up' });
    await removeWebhookAction(ID);
    await testWebhookAction(ID);
    expect(sent()).toEqual([
      ['POST', '/admin/webhooks', { url: URL_GIVEN, events: EVENTS }],
      ['PUT', `/admin/webhooks/${ID}`, { events: EVENTS, revision: 3 }],
      ['POST', `/admin/webhooks/${ID}/secret`, { revision: 4 }],
      ['DELETE', `/admin/webhooks/${ID}`, undefined],
      ['POST', `/admin/webhooks/${ID}/test`, undefined],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/webhooks');
  });

  it('sends nothing the API would refuse', async () => {
    const wrong = { kind: 'invalid', message: ADD.invalid };
    for (const url of ['http://hooks.example.test', 'https://a:b@hooks.example.test', 'hello']) {
      expect(await addWebhookAction({ url, events: EVENTS })).toEqual(wrong);
    }
    const refused = { kind: 'refused', reason: 'failed' };
    expect(await changeWebhookAction(ID, { events: [], revision: 0 })).toMatchObject(refused);
    expect(await renewSecretAction(ID, {})).toMatchObject(refused);
    expect(await removeWebhookAction('../people')).toMatchObject(refused);
    expect(await testWebhookAction(null)).toMatchObject(refused);
    expect(api).not.toHaveBeenCalled();
  });

  it('says at the address that it cannot be reached', async () => {
    fails('validation_failed', 400, 'body.url');
    expect(await addWebhookAction({ url: 'https://10.0.0.1/', events: EVENTS })).toEqual({
      kind: 'invalid',
      message: ADD.notReached,
    });
  });

  it.each([
    ['duplicate', ['conflict', 409, 'url']],
    ['full', ['conflict', 409, 'limit']],
    ['moved', ['conflict', 409, 'revision']],
    ['no_tool', ['conflict', 409, 'toolId']],
    ['no_directory', ['conflict', 409, 'directoryIds']],
    ['tests', ['conflict', 409, 'tests']],
    ['needs_key', ['conflict', 409, 'CONNECTOR_SECRETS_KEY']],
    ['failed', ['conflict', 409]],
    ['gone', ['not_found', 404]],
    ['not_allowed', ['forbidden', 403]],
    ['unreachable', ['unreachable', 0]],
  ] as const)('says %s', async (reason, [code, status, ...paths]) => {
    fails(code, status, ...paths);
    expect(await testWebhookAction(ID)).toMatchObject({ kind: 'refused', reason });
  });
});

describe('the page of the webhooks', () => {
  it('names the outside tool a webhook belongs to', async () => {
    const tools = [{ id: ID, name: 'Typing practice' }];
    api.mockResolvedValueOnce({ ok: true, data: { items: [{ ...HOOK, toolId: ID }], tools } });
    api.mockResolvedValueOnce({ ok: true, data: { items: [] } });
    expect(await loadWebhooks()).toMatchObject({
      items: [{ toolName: 'Typing practice' }],
      choices: { tools, directory: false },
    });
  });

  it('still shows a webhook whose last messages could not be read', async () => {
    api.mockResolvedValueOnce({ ok: true, data: { items: [HOOK] } });
    api.mockResolvedValueOnce({
      ok: false,
      failure: { code: 'internal', status: 500, requestId: null },
    });
    expect(await loadWebhooks()).toEqual({
      items: [{ webhook: HOOK, deliveries: null }],
      needsKey: false,
      choices: { tools: [], directory: false },
    });
  });
});
