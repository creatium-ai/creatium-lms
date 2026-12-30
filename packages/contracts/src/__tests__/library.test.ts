import { describe, expect, it } from 'vitest';
import {
  AddLibraryItemBody,
  LibraryItem,
  LibraryListQuery,
  LibraryReadListQuery,
  UpdateLibraryItemBody,
} from '../library.js';

const LINK = { kind: 'link', url: 'https://example.test/guide' };
const COACH = { kind: 'coach', url: 'https://coach.example.test', targetId: 'coach-7' };
const TOOL = { kind: 'lti', toolId: '7f0c2b5e-52d5-4f0b-9f43-2f6f0f4b8a11' };

const adds = (body: object) => AddLibraryItemBody.safeParse({ title: 'Guide', ...body }).success;

describe('adding to the library', () => {
  it('needs a title and content, and fills in the rest', () => {
    expect(AddLibraryItemBody.parse({ title: ' Guide ', content: LINK })).toEqual({
      title: 'Guide',
      description: null,
      content: { ...LINK, completionRule: 'on_confirm' },
      thumbnailUrl: null,
    });
  });

  it.each([
    ['a video', { kind: 'video', url: 'https://example.test/talk.mp4' }],
    ['a coach', COACH],
    ['a roleplay', { ...COACH, kind: 'roleplay' }],
    ['an outside tool', TOOL],
  ])('takes %s', (_, content) => {
    expect(adds({ content })).toBe(true);
  });

  it.each([
    ['no content', undefined],
    ['a SCORM package', { kind: 'scorm' }],
    ['a cmi5 package', { kind: 'cmi5' }],
    ['an outside tool without its id', { kind: 'lti', url: 'https://tool.example.test' }],
    ['a text, which nothing plays', { kind: 'text', url: 'https://example.test' }],
    ['a script address', { kind: 'link', url: 'javascript:alert(1)' }],
    ['a coach without its id', { kind: 'coach', url: 'https://coach.example.test' }],
    ['a coach id that changes the path', { ...COACH, targetId: '../admin' }],
    ['a coach address with a question', { ...COACH, url: 'https://coach.example.test/?a=1' }],
    ['a coach address with a fragment', { ...COACH, url: 'https://coach.example.test/#a' }],
    ['a web page with a coach id', { ...LINK, targetId: 'coach-7' }],
  ])('refuses %s', (_, content) => {
    expect(adds({ content })).toBe(false);
  });

  it('refuses a description over the limit of a course item', () => {
    expect(adds({ content: LINK, description: 'a'.repeat(500) })).toBe(true);
    expect(adds({ content: LINK, description: 'a'.repeat(501) })).toBe(false);
  });
});

describe('changing a library item', () => {
  it('leaves out what was not sent', () => {
    expect(UpdateLibraryItemBody.parse({ title: 'New' })).toEqual({ title: 'New' });
  });

  it('takes when the sender read the item, which alone changes nothing', () => {
    const seenUpdatedAt = '2026-12-02T10:00:00.000Z';
    const body = { title: 'New', seenUpdatedAt };
    expect(UpdateLibraryItemBody.parse(body)).toEqual(body);
    expect(UpdateLibraryItemBody.safeParse({ seenUpdatedAt }).success).toBe(false);
  });

  it.each([[{}], [{ title: '' }], [{ archivedAt: null }], [{ content: null }]])(
    'refuses %j',
    (body) => {
      expect(UpdateLibraryItemBody.safeParse(body).success).toBe(false);
    },
  );

  it.each(['scorm', 'cmi5'])('refuses generic edits that send %s package content', (kind) => {
    expect(UpdateLibraryItemBody.safeParse({ content: { kind } }).success).toBe(false);
  });
});

describe('the library list', () => {
  it('holds what is offered unless the archived ones are asked for', () => {
    expect(LibraryListQuery.parse({})).toEqual({
      limit: 25,
      archived: false,
      forCourse: false,
    });
    expect(LibraryListQuery.parse({ archived: 'true' }).archived).toBe(true);
  });

  it('is filtered by a kind the library can hold', () => {
    expect(LibraryListQuery.safeParse({ kind: 'coach' }).success).toBe(true);
  });

  it.each(['scorm', 'cmi5'])('accepts %s filters only in the management read query', (kind) => {
    expect(LibraryListQuery.safeParse({ kind }).success).toBe(false);
    expect(LibraryReadListQuery.parse({ kind })).toMatchObject({ kind, forCourse: false });
    expect(LibraryReadListQuery.parse({ kind, forCourse: 'true' })).toMatchObject({
      kind,
      forCourse: true,
    });
  });

  it.each(['scorm', 'cmi5'])('answers %s package kind without private package fields', (kind) => {
    const item = {
      id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01',
      title: 'Guide',
      description: null,
      content: COACH,
      thumbnailUrl: null,
      usedInCourses: 0,
      archivedAt: null,
      createdAt: '2026-12-23T10:00:00.000Z',
      updatedAt: '2026-12-23T10:00:00.000Z',
    };
    expect(LibraryItem.safeParse(item).success).toBe(true);
    expect(
      LibraryItem.parse({
        ...item,
        content: { kind, storagePrefix: 'example/prefix/', launchHref: 'index.html', manifest: {} },
      }),
    ).toEqual({ ...item, content: { kind } });
  });
});
