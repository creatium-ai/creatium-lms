// @vitest-environment node
import { createPublicKey } from 'node:crypto';
import type { LtiField, LtiToolChange } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anLtiTool,
  aPastedTool,
  aTool,
  PASTED_KEY,
  TOOL_ID,
} from '../../../../../../../test/outside-tools';
import { addTool, changeTool, removeTool, testTool } from '../tools';

const api = vi.hoisted(() => ({
  fetchLtiTools: vi.fn(),
  createLtiTool: vi.fn(),
  changeLtiTool: vi.fn(),
  removeLtiTool: vi.fn(),
  testLtiTool: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../../../../../../_api/lti-tools', () => api);
vi.mock('next/cache', () => ({ revalidatePath: api.revalidatePath }));

const PAGE = '/admin/settings/outside-tools';
const INPUT = {
  name: 'Practice coach',
  loginUrl: 'https://tool.example.org/login',
  redirectUris: ['https://tool.example.org/launch'],
  targetLinkUri: 'https://tool.example.org/launch',
  key: { kind: 'public_key', key: JSON.stringify({ kty: 'RSA', n: PASTED_KEY, e: 'AQAB' }) },
};
const ok = <T>(data: T) => ({ ok: true, data });
const no = (kind: string, more: object = {}) => ({ ok: false, kind, ...more });
const refused = (reason: string, requestId: string | null = null) => ({
  kind: 'refused',
  reason,
  requestId,
});
const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  info.mockClear();
});

describe('adding a tool', () => {
  it('reports a removed tool when a retry finds it gone', async () => {
    api.createLtiTool.mockResolvedValue(no('conflict'));
    expect(await addTool({ ...INPUT, addKey: TOOL_ID })).toEqual(refused('gone'));
  });

  it('warns when another pasted key is on the tool after a lost answer', async () => {
    api.createLtiTool.mockResolvedValue(ok(aPastedTool()));
    const key = { kind: 'public_key', key: JSON.stringify({ kty: 'RSA', n: 'other', e: 'AQAB' }) };
    expect(await addTool({ ...INPUT, key, addKey: TOOL_ID })).toMatchObject({
      kind: 'moved',
      isOtherKey: true,
    });
  });

  it('gives the tool back with our addresses, and without the key that was pasted', async () => {
    api.createLtiTool.mockResolvedValue(ok(aPastedTool()));
    const result = await addTool(INPUT);
    expect(result).toEqual({ kind: 'added', tool: aTool({ keyUrl: null }) });
    expect(JSON.stringify(result)).not.toContain(PASTED_KEY);
    expect(api.createLtiTool).toHaveBeenCalledWith({ ...INPUT, custom: {}, allowedFields: [] });
    expect(api.revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it.each(['single line', 'indented', 'blank lines'])(
    'recognizes the same SPKI key with %s',
    async (layout) => {
      const exported = createPublicKey({
        key: JSON.parse(INPUT.key.key),
        format: 'jwk',
      })
        .export({ format: 'pem', type: 'spki' })
        .toString();
      const lines = exported.trim().split('\n');
      const body = lines.slice(1, -1);
      const pem =
        layout === 'single line'
          ? lines.join('')
          : [
              lines[0],
              ...body.map((line) => (layout === 'indented' ? `  ${line}` : `${line}\n`)),
              lines.at(-1),
            ].join('\n');
      api.createLtiTool.mockResolvedValue(ok(aPastedTool()));
      expect(await addTool({ ...INPUT, key: { ...INPUT.key, key: pem }, addKey: TOOL_ID })).toEqual(
        { kind: 'added', tool: aTool({ keyUrl: null }) },
      );
    },
  );

  it('logs the id only', async () => {
    api.createLtiTool.mockResolvedValue(ok(anLtiTool()));
    await addTool(INPUT);
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).toContain(TOOL_ID);
    expect(logged).not.toContain('Practice coach');
  });

  it('names the fields the API refused', async () => {
    api.createLtiTool.mockResolvedValue(no('invalid', { paths: ['loginUrl', 'key.key'] }));
    expect(await addTool(INPUT)).toEqual({ kind: 'invalid', fields: ['loginUrl', 'keyText'] });
    api.createLtiTool.mockResolvedValue(no('invalid', { paths: ['body'] }));
    expect(await addTool(INPUT)).toEqual(refused('failed'));
  });

  it('says that it failed when only custom parameters were refused, which the form had allowed', async () => {
    api.createLtiTool.mockResolvedValue(no('invalid', { paths: ['body.custom.level'] }));
    expect(await addTool(INPUT)).toEqual(refused('failed'));
  });

  it('asks the API for nothing when the input is not a tool', async () => {
    expect(await addTool({ name: 'x' })).toEqual(refused('failed'));
    expect(api.createLtiTool).not.toHaveBeenCalled();
  });
});

describe('changing a tool', () => {
  const now = (allowedFields: LtiField[]) =>
    api.fetchLtiTools.mockResolvedValue(ok({ items: [anLtiTool({ allowedFields })] }));

  it('sends the change', async () => {
    api.changeLtiTool.mockResolvedValue(ok(anLtiTool()));
    expect(await changeTool(TOOL_ID, { name: 'Sales coach' }, [])).toEqual({ kind: 'changed' });
    expect(api.changeLtiTool).toHaveBeenCalledWith(TOOL_ID, { name: 'Sales coach' });
    expect(api.revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it('puts what was ticked on the personal fields as they are now', async () => {
    now(['name']);
    api.changeLtiTool.mockResolvedValue(ok(anLtiTool()));
    const ticked = { allowedFields: ['name', 'email', 'roles'] };
    expect(await changeTool(TOOL_ID, ticked, ['name', 'email'])).toEqual({ kind: 'changed' });
    expect(api.changeLtiTool).toHaveBeenCalledWith(TOOL_ID, {
      allowedFields: ['name', 'roles'],
      was: { allowedFields: ['name'] },
    });
  });

  it.each([
    [no('unavailable', { reason: 'network' }), refused('failed')],
    [no('off'), refused('failed')],
    [no('forbidden'), refused('not_allowed')],
    [ok({ items: [] }), refused('gone')],
  ])('sends nothing when the personal fields cannot be read now: %j', async (answer, result) => {
    api.fetchLtiTools.mockResolvedValue(answer);
    expect(await changeTool(TOOL_ID, { allowedFields: ['name'] }, [])).toEqual(result);
    expect(api.changeLtiTool).not.toHaveBeenCalled();
  });

  it.each([
    ['../me', { name: 'x' }],
    [TOOL_ID, {}],
    [TOOL_ID, { owner: 'x' }],
    // Without what they were, what was ticked is not known.
    [TOOL_ID, { allowedFields: ['name'] }],
  ])('asks the API for nothing about %s with %j', async (id, input) => {
    expect(await changeTool(id, input, undefined)).toEqual(refused('failed'));
    expect(api.changeLtiTool).not.toHaveBeenCalled();
  });
});

describe('two admins who change what a tool is told', () => {
  /** An API that has one tool and, as the real one, compares what was seen. */
  function anApi(allowedFields: LtiField[]) {
    const stored = { allowedFields };
    const plain = (list: readonly LtiField[]) => [...list].sort().join();
    api.fetchLtiTools.mockImplementation(() =>
      Promise.resolve(ok({ items: [anLtiTool({ allowedFields: stored.allowedFields })] })),
    );
    api.changeLtiTool.mockImplementation(
      (_id: string, { allowedFields: next, was }: Required<LtiToolChange>) => {
        const isKnown = [was.allowedFields ?? [], next]
          .map(plain)
          .includes(plain(stored.allowedFields));
        if (!isKnown) {
          return Promise.resolve(no('conflict', { paths: ['allowedFields'] }));
        }
        stored.allowedFields = next;
        return Promise.resolve(ok(anLtiTool(stored)));
      },
    );
    return stored;
  }
  const save = (allowedFields: LtiField[]) => changeTool(TOOL_ID, { allowedFields }, ['email']);

  it.each<[string, LtiField[][]]>([
    ['takes the email away', [[], ['email', 'roles']]],
    ['adds the roles', [['email', 'roles'], []]],
  ])('both keep their ticks when the one who %s is first', async (_, lists) => {
    const stored = anApi(['email']);
    expect(await Promise.all(lists.map(save))).toEqual([{ kind: 'changed' }, { kind: 'changed' }]);
    expect(stored.allowedFields).toEqual(['roles']);
    expect(api.changeLtiTool).toHaveBeenCalledTimes(3);
  });

  it('gives up after three tries, and says no more than that it failed', async () => {
    anApi(['email']);
    api.changeLtiTool.mockResolvedValue(no('conflict', { paths: ['allowedFields'] }));
    expect(await save([])).toEqual(refused('failed'));
    expect(api.changeLtiTool).toHaveBeenCalledTimes(3);
  });

  it('does not send again what got no answer', async () => {
    anApi(['email']);
    api.changeLtiTool.mockResolvedValue(no('unavailable', { reason: 'network' }));
    expect(await save([])).toEqual(refused('unreachable'));
    expect(api.changeLtiTool).toHaveBeenCalledTimes(1);
  });
});

describe('lines that someone else saved first', () => {
  const change = { custom: { level: 'two' }, was: { custom: {} } };
  const clash = no('conflict', { paths: ['custom'] });

  it.each(['loginUrl', 'targetLinkUri', 'deepLinkUrl'])(
    'refreshes the saved tool after a %s conflict',
    async (field) => {
      api.changeLtiTool.mockResolvedValue(no('conflict', { paths: [field] }));
      api.fetchLtiTools.mockResolvedValue(ok({ items: [anLtiTool({ name: 'Theirs' })] }));
      expect(await changeTool(TOOL_ID, { name: 'Mine' }, [])).toEqual({
        kind: 'meanwhile',
        now: aTool({ name: 'Theirs' }),
      });
    },
  );

  it('gives the tool as it is now', async () => {
    api.changeLtiTool.mockResolvedValue(clash);
    api.fetchLtiTools.mockResolvedValue(ok({ items: [anLtiTool({ name: 'Theirs' })] }));
    expect(await changeTool(TOOL_ID, change, [])).toEqual({
      kind: 'meanwhile',
      now: aTool({ name: 'Theirs' }),
    });
    expect(api.changeLtiTool).toHaveBeenCalledWith(TOOL_ID, change);
    expect(JSON.stringify(info.mock.calls)).not.toContain('level');
  });

  it('says that it could not be read', async () => {
    api.changeLtiTool.mockResolvedValue(clash);
    api.fetchLtiTools.mockResolvedValue(no('unavailable', { reason: 'network' }));
    expect(await changeTool(TOOL_ID, change, [])).toEqual({ kind: 'meanwhile', now: null });
  });

  it('keeps what was seen of the lines when the personal fields are sent too', async () => {
    api.fetchLtiTools.mockResolvedValue(ok({ items: [anLtiTool({ allowedFields: [] })] }));
    api.changeLtiTool.mockResolvedValue(ok(anLtiTool()));
    await changeTool(TOOL_ID, { ...change, allowedFields: ['name'] }, []);
    expect(api.changeLtiTool).toHaveBeenCalledWith(TOOL_ID, {
      ...change,
      allowedFields: ['name'],
      was: { custom: {}, allowedFields: [] },
    });
  });
});

describe('removing a tool', () => {
  const seen = anLtiTool().updatedAt;

  it('removes it', async () => {
    api.removeLtiTool.mockResolvedValue(ok(null));
    expect(await removeTool(TOOL_ID, seen)).toEqual({ kind: 'removed' });
    expect(api.removeLtiTool).toHaveBeenCalledWith(TOOL_ID, seen);
    expect(api.revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it.each([undefined, 'not a date'])(
    'does not remove without a valid version: %s',
    async (value) => {
      expect(await removeTool(TOOL_ID, value)).toEqual(refused('failed'));
      expect(api.removeLtiTool).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['conflict', { paths: ['updatedAt'] }, refused('moved')],
    ['conflict', {}, refused('in_use')],
    ['forbidden', {}, refused('not_allowed')],
    ['not_found', {}, refused('gone')],
    ['signed_out', {}, refused('signed_out')],
    ['unavailable', { reason: 'network' }, refused('unreachable')],
    ['unavailable', { reason: 'auth' }, refused('failed')],
    ['unreadable', { requestId: null }, refused('unreachable')],
    ['error', { requestId: 'req-7' }, refused('failed', 'req-7')],
  ])('turns %s %j into what to say', async (kind, more, result) => {
    api.removeLtiTool.mockResolvedValue(no(kind, more));
    expect(await removeTool(TOOL_ID, seen)).toEqual(result);
    expect(api.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('testing a tool', () => {
  it('gives what was found and changes nothing', async () => {
    const check = { login: 'answers', key: 'usable' };
    api.testLtiTool.mockResolvedValue(ok(check));
    expect(await testTool(TOOL_ID)).toEqual({ kind: 'tested', check });
    expect(api.revalidatePath).not.toHaveBeenCalled();
  });

  it('says when it was tested too often', async () => {
    api.testLtiTool.mockResolvedValue(no('too_many'));
    expect(await testTool(TOOL_ID)).toEqual(refused('too_many'));
    expect(await testTool('../me')).toEqual(refused('failed'));
  });
});
