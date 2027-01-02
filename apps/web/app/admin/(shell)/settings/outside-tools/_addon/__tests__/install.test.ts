// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { anLtiTool, TOOL_ID } from '../../../../../../../test/outside-tools';
import { installFromFile, readFile, updateFromFile } from '../install';

const api = vi.hoisted(() => ({
  readAddon: vi.fn(),
  installAddon: vi.fn(),
  updateAddon: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../../../../../../_api/lti-addons', () => api);
vi.mock('next/cache', () => ({ revalidatePath: api.revalidatePath }));
const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);

const ALLOW = { fields: ['name'], roster: 'off', events: [] };
const INPUT = { file: '{}', allow: ALLOW };
beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  info.mockClear();
});

it('does not send a file that is empty or too large', async () => {
  for (const file of ['', 'x'.repeat(65_537), undefined]) {
    expect(await readFile({ file })).toEqual({ kind: 'wrong', parts: [] });
  }
  expect(api.readAddon).not.toHaveBeenCalled();
});

it('gives the tool and its secret, and logs neither secret nor file', async () => {
  const data = { tool: anLtiTool(), secret: 'whsec_made-up' };
  api.installAddon.mockResolvedValue({ ok: true, data });
  const result = await installFromFile(INPUT);
  expect(api.installAddon).toHaveBeenCalledWith(INPUT);
  expect(result).toMatchObject({ kind: 'installed', secret: 'whsec_made-up' });
  expect(api.revalidatePath).toHaveBeenCalled();
  expect(info.mock.calls.flat().join()).toContain(TOOL_ID);
  expect(info.mock.calls.flat().join()).not.toContain('whsec_');
});

it.each([
  ['there', /already/],
  ['hosts', /no longer allows/],
  ['limit', /as many webhooks/],
  ['CONNECTOR_SECRETS_KEY', /no key/],
  ['something new', /Choose the file again/],
])('says why it was not added: %s', async (path, words) => {
  api.installAddon.mockResolvedValue({ ok: false, kind: 'conflict', paths: [path] });
  expect(await installFromFile(INPUT)).toEqual({
    kind: 'not_added',
    message: expect.stringMatching(words) as string,
  });
});

it('sends nothing when the answer is not one the form can give', async () => {
  const wrong = { ...INPUT, allow: { ...ALLOW, fields: ['address'] } };
  expect(await installFromFile(wrong)).toMatchObject({ kind: 'not_added' });
  expect(api.installAddon).not.toHaveBeenCalled();
});

it('updates with what was seen, and says when that is no longer so', async () => {
  const update = { ...INPUT, seen: 'as it was' };
  api.updateAddon.mockResolvedValue({ ok: true, data: { tool: anLtiTool() } });
  expect(await updateFromFile(update)).toMatchObject({ kind: 'installed', secret: null });
  expect(api.updateAddon).toHaveBeenCalledWith(update);
  api.updateAddon.mockResolvedValue({ ok: false, kind: 'conflict', paths: ['seen'] });
  expect(await updateFromFile(update)).toMatchObject({
    message: expect.stringMatching(/changed since/) as string,
  });
  api.updateAddon.mockClear();
  expect(await updateFromFile(INPUT)).toMatchObject({ kind: 'not_added' });
  expect(api.updateAddon).not.toHaveBeenCalled();
});
