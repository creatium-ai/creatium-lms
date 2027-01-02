import { describe, expect, it } from 'vitest';
import {
  AddWikiPageBody,
  ChangeWikiPageBody,
  CourseWiki,
  initialWikiSettings,
  MyCourseWiki,
  restoredWikiRevision,
  SaveWikiPageBody,
  wikiEditConflict,
  WikiPage,
  WikiScope,
  WikiSettings,
} from '../index.js';

const id = '6fcc2c55-8724-47ef-924e-db5108b0bac0';
const page = {
  title: 'How we handle refunds',
  doc: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '30 days' }] }],
  },
};
const edit = SaveWikiPageBody.parse({ ...page, revision: 2 });

describe('course and team wikis', () => {
  it('starts each wiki off without choosing any editors', () => {
    expect(WikiSettings.parse(initialWikiSettings())).toEqual({
      version: 0,
      enabled: false,
      editors: { mode: 'selected', userIds: [] },
    });
    expect(WikiSettings.safeParse({}).success).toBe(false);
  });

  it('takes exactly one course or team, never a company supplied by the writer', () => {
    const course = { kind: 'course', courseId: id };
    const team = { kind: 'team', teamId: id };
    expect(WikiScope.parse(course)).toEqual(course);
    expect(WikiScope.parse(team)).toEqual(team);
    expect(WikiScope.safeParse({ ...course, teamId: id }).success).toBe(false);
    expect(WikiScope.safeParse({ ...team, organisationId: id }).success).toBe(false);
  });

  it('counts each chosen person once and keeps the two policies distinct', () => {
    const settings = { version: 1, enabled: true };
    const selected = { mode: 'selected', userIds: [id, id.toUpperCase()] };
    expect(WikiSettings.parse({ ...settings, editors: selected }).editors).toEqual({
      mode: 'selected',
      userIds: [id],
    });
    const everyone = { ...settings, editors: { mode: 'everyone' } };
    expect(WikiSettings.parse(everyone)).toEqual(everyone);
    expect(WikiSettings.safeParse({ ...everyone, version: -1 }).success).toBe(false);
    expect(
      WikiSettings.safeParse({ ...settings, editors: { ...selected, mode: 'everyone' } }).success,
    ).toBe(false);
  });
});

describe('wiki revisions', () => {
  it('appends a fresh revision on restore and refuses stale or unrelated versions', () => {
    const current = WikiPage.parse({
      ...edit,
      id,
      editedAt: '2026-12-26T05:00:00Z',
      editedBy: null,
      deleted: false,
    });
    const earlier = WikiPage.parse({
      ...current,
      title: 'Earlier title',
      doc: { type: 'doc', content: [] },
      revision: 1,
    });
    const change = { action: 'restore', revision: 2, fromRevision: 1 } as const;
    expect(restoredWikiRevision(change, current, earlier)).toEqual({
      id,
      revision: 3,
      title: earlier.title,
      doc: earlier.doc,
    });
    expect(current.revision).toBe(2);
    expect(current.doc).toEqual(page.doc);
    expect(earlier.revision).toBe(1);
    expect(restoredWikiRevision(change, { ...current, revision: 3 }, earlier)).toBeNull();
    expect(restoredWikiRevision(change, { ...current, deleted: true }, earlier)).toBeNull();
    const other = { ...earlier, id: '2d8c2b80-2b19-40eb-b653-08b824a7249a' };
    expect(restoredWikiRevision(change, current, other)).toBeNull();
  });

  it('reads editor documents and leaves a former author unnamed', () => {
    const current = {
      id,
      ...edit,
      editedAt: '2026-12-26T05:00:00Z',
      editedBy: null,
      deleted: false,
    };
    expect(WikiPage.parse(current)).toEqual(current);
    expect(AddWikiPageBody.parse(page)).toEqual(page);
  });

  it.each([
    { title: ' ' },
    { doc: '<p>raw markup</p>' },
    { revision: undefined },
    { revision: 0 },
    { editedBy: 'Another person' },
    { deleted: false },
  ])('rejects an invalid or server-owned change %j', (change) => {
    expect(SaveWikiPageBody.safeParse({ ...edit, ...change }).success).toBe(false);
  });

  it('restores only an earlier revision, without accepting a replacement document', () => {
    const restore = { action: 'restore', revision: 3, fromRevision: 2 };
    expect(ChangeWikiPageBody.parse(restore)).toEqual(restore);
    expect(ChangeWikiPageBody.safeParse({ ...restore, fromRevision: 3 }).success).toBe(false);
    expect(ChangeWikiPageBody.safeParse({ ...restore, doc: page.doc }).success).toBe(false);
  });

  it.each(['delete', 'recover'])('requires the current revision to %s a page', (action) => {
    expect(ChangeWikiPageBody.parse({ action, revision: 1 }).revision).toBe(1);
    expect(ChangeWikiPageBody.safeParse({ action }).success).toBe(false);
  });

  it('keeps the second writer’s words for a new page without rebasing their edit', () => {
    expect(wikiEditConflict(edit, { revision: 2, deleted: false })).toBeNull();
    const copy = wikiEditConflict(edit, { revision: 3, deleted: false });
    expect(AddWikiPageBody.parse(copy)).toEqual(page);
    expect(SaveWikiPageBody.safeParse(copy).success).toBe(false);
    expect(edit.revision).toBe(2);
  });

  it('offers a copy if the page was deleted while open', () => {
    expect(wikiEditConflict(edit, { revision: 2, deleted: true })).toEqual(page);
  });
});

describe('the page that the authors of a course write', () => {
  const at = '2027-01-01T09:00:00.000Z';

  it('is null until someone starts it', () => {
    expect(CourseWiki.parse({ page: null })).toEqual({ page: null });
    expect(MyCourseWiki.parse({ page: null })).toEqual({ page: null });
  });

  it('tells its authors who wrote last, and its learners only the words and the time', () => {
    const card = { id, isEmpty: false, editedAt: at, editedBy: null };
    expect(CourseWiki.parse({ page: card })).toEqual({ page: card });
    const mine = MyCourseWiki.parse({ page: { doc: page.doc, editedAt: at, editedBy: 'Alice' } });
    expect(mine).toEqual({ page: { doc: page.doc, editedAt: at } });
  });
});
