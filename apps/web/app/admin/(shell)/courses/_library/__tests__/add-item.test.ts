// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_ID, fileContent } from '../../../../../../test/lesson-files';
import { aLibraryItem } from '../../../../../../test/library';
import { addLibraryItem, type LibraryItem } from '../../../../../_api/library';
import { FIELD_ERRORS } from '../../_form/form-copy';
import { addTool } from '../add-tool-action';
import { addItem } from '../add-item';
import { ITEM_ERRORS, SERVER_URL_ERROR } from '../copy';
import { EMPTY_ITEM } from '../item-form';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/library', () => ({ addLibraryItem: vi.fn() }));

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

it('accepts an empty skill list from an older link form without sending it', async () => {
  const form = { ...PAGE, activity: 'assessment', skillIds: [] };
  expect(await addItem(form, [form])).toMatchObject({ kind: 'added' });
  expect(sent()?.content).not.toHaveProperty('skillIds');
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

  it('sends a file by its id', async () => {
    const data = aLibraryItem({ title: 'Price talk', description: null, content: fileContent() });
    vi.mocked(addLibraryItem).mockResolvedValue({ ok: true, data });
    const added = await addItem({ ...PAGE, kind: 'file', fileId: FILE_ID });
    expect(added).toEqual({ kind: 'added', title: 'Price talk' });
    expect(sent()?.content).toEqual({ kind: 'file', fileId: FILE_ID });
  });

  it('says when another file is there since an earlier try', async () => {
    const content = fileContent({ fileId: '99999999-9999-4999-8999-999999999902' });
    const data = aLibraryItem({ title: 'Price talk', description: null, content });
    vi.mocked(addLibraryItem).mockResolvedValue({ ok: true, data });
    const added = await addItem({ ...PAGE, kind: 'file', fileId: FILE_ID });
    expect(added).toMatchObject({ kind: 'moved', latest: { content } });
  });

  it('says when the file is no longer kept', async () => {
    const paths = ['content.fileId'];
    vi.mocked(addLibraryItem).mockResolvedValue({ ok: false, kind: 'not_found', paths });
    const result = await addItem({ ...PAGE, kind: 'file', fileId: FILE_ID });
    expect(result).toEqual({ kind: 'file_gone', title: null });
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

  it('still takes a form that was opened before files could be added', async () => {
    const { fileId: _none, ...before } = PAGE;
    expect(await addItem(before)).toMatchObject({ kind: 'added' });
    const file = { ...before, kind: 'file' };
    expect(await addItem(file)).toMatchObject({ kind: 'invalid' });
    expect(addLibraryItem).toHaveBeenCalledOnce();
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

it('adds a verified choice by reference and refuses browser-supplied launch parameters', async () => {
  const content = {
    kind: 'lti',
    toolId: crypto.randomUUID(),
    choiceId: crypto.randomUUID(),
    url: PAGE.url,
  };
  const item = { title: 'Maps', content };
  expect(await addTool({ ...item, content: { ...content, custom: { activity: 'two' } } })).toBe(
    false,
  );
  expect(addLibraryItem).not.toHaveBeenCalled();
  expect(await addTool(item)).toBe(false);
  const key = crypto.randomUUID();
  expect(await addTool({ ...item, key })).toBe(true);
  expect(sent()?.key).toBe(key);
  expect(sent()?.content).toEqual(content);
  expect(revalidatePath).toHaveBeenCalledWith('/admin/courses/library');
});
