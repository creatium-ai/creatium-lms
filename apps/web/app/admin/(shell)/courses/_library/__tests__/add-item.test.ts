// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem } from '../../../../../../test/library';
import { addLibraryItem, changeLibraryItem, type LibraryItem } from '../../../../../_api/library';
import { FIELD_ERRORS } from '../../_form/form-copy';
import { addItem } from '../add-item';
import { ITEM_ERRORS, SERVER_URL_ERROR } from '../copy';
import { EMPTY_ITEM } from '../item-form';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/library', () => ({
  addLibraryItem: vi.fn(),
  changeLibraryItem: vi.fn(),
}));

const PAGE = { ...EMPTY_ITEM, title: ' Price talk ', url: 'https://learn.example.org/p' };
const VIDEO = { ...PAGE, kind: 'video' as const };
const COACH = {
  ...PAGE,
  kind: 'coach' as const,
  url: 'https://coach.example.org',
  targetId: 'sales-1',
};
const sent = () => vi.mocked(addLibraryItem).mock.calls[0]?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  // As the API: the item has what was sent.
  vi.mocked(addLibraryItem).mockImplementation(async (body) => ({
    ok: true,
    data: aLibraryItem(body as Partial<LibraryItem>),
  }));
});

describe('adding to the library', () => {
  it('says it is added when the address came back with the slash the API gave it', async () => {
    expect(await addItem(COACH)).toEqual({ kind: 'added', title: 'Price talk' });
    expect(await addItem({ ...PAGE, url: 'https://learn.example.org' })).toMatchObject({
      kind: 'added',
    });
  });

  it('sends a web page as the form says and draws the library again', async () => {
    expect(await addItem(PAGE)).toEqual({ kind: 'added', title: 'Price talk' });
    expect(sent()).toEqual({
      title: 'Price talk',
      description: null,
      thumbnailUrl: null,
      content: { kind: 'link', url: 'https://learn.example.org/p', completionRule: 'on_confirm' },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses/library');
  });

  it('says it is added when the item spells out what was left to it', async () => {
    const content = {
      kind: 'link',
      url: 'https://learn.example.org/p',
      completionRule: 'on_confirm',
      openIn: 'tab',
      mayRecord: false,
    } as const;
    const data = aLibraryItem({ title: 'Price talk', description: null, content });
    vi.mocked(addLibraryItem).mockResolvedValue({ ok: true, data });
    expect(await addItem(PAGE)).toMatchObject({ kind: 'added' });
  });

  it('sends what a link is and that it shows inside the course page', async () => {
    await addItem({ ...PAGE, activity: 'assessment', openIn: 'frame' });
    expect(sent()?.content).toMatchObject({ activity: 'assessment', openIn: 'frame' });
  });
});

it('keeps saved skills when retrying a link with a corrected address under the same key', async () => {
  const key = crypto.randomUUID();
  const skillIds = [crypto.randomUUID()];
  const before = { ...PAGE, activity: 'assessment' as const, skillIds };
  const content = {
    kind: 'link',
    url: PAGE.url,
    activity: before.activity,
    skillIds,
    completionRule: 'on_confirm',
  } as const;
  const data = aLibraryItem({ title: 'Price talk', description: null, content });
  vi.mocked(addLibraryItem).mockResolvedValue({ ok: true, data });
  vi.mocked(changeLibraryItem).mockResolvedValue({ ok: true, data });
  expect(await addItem({ ...before, key })).toEqual({ kind: 'added', title: data.title });
  expect(sent()).toMatchObject({ key, content });
  const same = { ...PAGE, activity: before.activity, key };
  expect(await addItem(same, [before])).toEqual({ kind: 'added', title: data.title });
  expect(changeLibraryItem).not.toHaveBeenCalled();
  const url = PAGE.url + '/new';
  const retry = { ...same, url };
  expect(await addItem(retry, [before])).toEqual({ kind: 'added', title: data.title });
  expect(changeLibraryItem).toHaveBeenCalledWith(data.id, {
    seenUpdatedAt: data.updatedAt,
    content: { ...content, url },
  });
});

describe('content fields', () => {
  it('sends a video with its length, or without one', async () => {
    await addItem({ ...VIDEO, minutes: '2', seconds: '5' });
    expect(sent()?.content).toMatchObject({ kind: 'video', durationSeconds: 125 });
    vi.mocked(addLibraryItem).mockClear();
    await addItem(VIDEO);
    expect(sent()?.content).toMatchObject({ durationSeconds: null, completionPercent: 90 });
  });

  it('sends a coach with its server and its ID there', async () => {
    await addItem(COACH);
    expect(sent()?.content).toEqual({
      kind: 'coach',
      url: 'https://coach.example.org/',
      targetId: 'sales-1',
    });
  });

  it('leaves out what was typed for another type', async () => {
    await addItem({ ...PAGE, targetId: 'sales-1', minutes: 'x' });
    expect(sent()?.content).not.toHaveProperty('targetId');
  });
});

describe('invalid library items', () => {
  it.each([
    ['no link', { ...PAGE, url: '' }, { url: ITEM_ERRORS.url }],
    ['a script', { ...PAGE, url: 'javascript:alert(1)' }, { url: ITEM_ERRORS.url }],
    [
      'a link too long',
      { ...PAGE, url: `https://learn.example.org/${'a'.repeat(3000)}` },
      { url: FIELD_ERRORS.urlTooLong },
    ],
    [
      'a server with a query',
      { ...COACH, url: 'https://c.example.org/?a=1' },
      { url: SERVER_URL_ERROR },
    ],
    ['no ID', { ...COACH, targetId: '' }, { targetId: ITEM_ERRORS.targetId }],
    ['a length in words', { ...VIDEO, minutes: 'two' }, { length: ITEM_ERRORS.length }],
    ['no title', { ...PAGE, title: ' ' }, { title: ITEM_ERRORS.title }],
    [
      'a long description',
      { ...PAGE, description: 'x'.repeat(501) },
      { description: ITEM_ERRORS.description },
    ],
  ])('refuses %s and sends nothing', async (_, values, errors) => {
    expect(await addItem(values)).toEqual({ kind: 'invalid', errors });
    expect(addLibraryItem).not.toHaveBeenCalled();
  });

  it('refuses input that is not the form', async () => {
    expect(await addItem({ ...PAGE, owner: 'me' })).toEqual({ kind: 'failed', requestId: null });
    expect(await addItem({ ...PAGE, kind: 'scorm' })).toEqual({ kind: 'failed', requestId: null });
    expect(addLibraryItem).not.toHaveBeenCalled();
  });
});

describe('failed library requests', () => {
  it('puts a refusal of the API on the field it names', async () => {
    vi.mocked(addLibraryItem).mockResolvedValue({
      ok: false,
      kind: 'invalid',
      paths: ['body.content.targetId'],
    });
    expect(await addItem(COACH)).toEqual({
      kind: 'invalid',
      errors: { targetId: ITEM_ERRORS.targetId },
    });
  });

  it('says when no answer came', async () => {
    vi.mocked(addLibraryItem).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    expect(await addItem(PAGE)).toEqual({ kind: 'unreachable' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
