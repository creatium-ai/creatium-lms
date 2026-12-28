import { describe, expect, it } from 'vitest';
import { LINK_ACTIVITIES } from '../content.js';
import { z } from 'zod';
import {
  DraftChange,
  DraftDetailsBody,
  DraftLessonBody,
  DraftLinkBody,
  DraftModuleBody,
  DraftModuleChangeBody,
  DraftPageBody,
  DraftPageLessonBody,
} from '../draft-changes.js';

const moduleId = crypto.randomUUID();
const lesson = { revision: 0, moduleId, title: 'Exits' };
const link = { ...lesson, url: 'https://example.test/a' };

describe('what an assistant can change in a draft', () => {
  it.each([
    ['details', DraftDetailsBody, { detailsRevision: 'a1', category: '' }],
    ['a module', DraftModuleBody, { revision: 0, title: 'Basics' }],
    ['the name of a module', DraftModuleChangeBody, { revision: 3, title: 'Basics' }],
    ['the place of a module', DraftModuleChangeBody, { revision: 3, position: 2 }],
    ['a link', DraftLinkBody, { ...link, position: 1 }],
    ['a page', DraftPageLessonBody, { ...lesson, markdown: 'Walk' }],
    ['the text of a page', DraftPageBody, { pageRevision: 1, nextBlock: null, markdown: 'Run' }],
    ['the place of a lesson', DraftLessonBody, { revision: 3, position: 2 }],
  ])('takes %s', (_name, schema, body) => {
    expect(schema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['details without the revision', DraftDetailsBody, { title: 'Fire' }],
    ['no change of the details', DraftDetailsBody, { detailsRevision: 'a1' }],
    ['the content of the course', DraftDetailsBody, { detailsRevision: 'a1', content: {} }],
    ['a state', DraftDetailsBody, { detailsRevision: 'a1', title: 'A', published: true }],
    ['a module without a name', DraftModuleBody, { revision: 0, title: ' ' }],
    ['a place before the first', DraftModuleBody, { revision: 0, title: 'A', position: 0 }],
    ['an address that runs something', DraftLinkBody, { ...lesson, url: 'javascript:alert(1)' }],
    ['an activity it does not know', DraftLinkBody, { ...link, activity: 'game' }],
    // How it is shown, and what it may use, is for a person to decide in the LMS.
    ['a link inside the page', DraftLinkBody, { ...link, openIn: 'frame' }],
    ['the microphone', DraftLinkBody, { ...link, activity: 'coach', mayRecord: true }],
    // How it is shown, and what it may use, is for a person to decide in the LMS.
    ['a link inside the page', DraftLinkBody, { ...link, openIn: 'frame' }],
    ['the microphone', DraftLinkBody, { ...link, mayRecord: true }],
    ['a lesson without a module', DraftPageLessonBody, { revision: 0, title: 'A', markdown: '' }],
    ['a part that does not say where it ends', DraftPageBody, { pageRevision: 1, markdown: 'A' }],
    ['no change of a module', DraftModuleChangeBody, { revision: 3 }],
    ['a module for a module', DraftModuleChangeBody, { revision: 3, title: 'A', moduleId }],
    ['no change of a lesson', DraftLessonBody, { revision: 3 }],
  ])('refuses %s', (_name, schema, body) => {
    expect(schema.safeParse(body).success).toBe(false);
  });

  it.each(LINK_ACTIVITIES)(
    'takes a link with the activity %s, at any address a browser opens',
    (activity) => {
      expect(DraftLinkBody.parse({ ...link, activity })).toMatchObject({ activity });
      const url = 'http://example.test/a';
      expect(DraftLinkBody.safeParse({ ...link, url, activity }).success).toBe(true);
    },
  );

  it('leaves out what a plain web page is not', () => {
    expect(DraftLinkBody.parse(link)).not.toHaveProperty('activity');
  });

  it.each([
    ['a new lesson', DraftLinkBody, /Left out, it goes to the end/],
    ['a changed module', DraftModuleChangeBody, /Left out, it stays where it is/],
    ['a changed lesson', DraftLessonBody, /Left out, it stays where it is.*other module/],
  ])('tells an assistant where %s stands without a position', (_name, schema, words) => {
    const { properties } = z.toJSONSchema(schema, { io: 'input' });
    expect(properties?.position).toMatchObject({ description: expect.stringMatching(words) });
  });
});

describe('one change, whole', () => {
  const courseId = crypto.randomUUID();
  const title = { revision: 3, title: 'Exits' };
  const text = { pageRevision: 1, nextBlock: null, markdown: 'Run' };

  it.each([
    { kind: 'details', params: { courseId }, body: { detailsRevision: 'a1', title: 'Fire' } },
    { kind: 'new_module', params: { courseId }, body: title },
    { kind: 'module', params: { courseId, moduleId }, body: title },
    { kind: 'new_page_lesson', params: { courseId }, body: { ...lesson, markdown: 'Walk' } },
    { kind: 'new_link_lesson', params: { courseId }, body: { ...link, activity: 'coach' } },
    { kind: 'lesson', params: { courseId, lessonId: crypto.randomUUID() }, body: title },
    { kind: 'page', params: { courseId, pageId: crypto.randomUUID() }, body: { ...text, from: 0 } },
  ])('is kept as it is and read back the same: $kind', (change) => {
    const kept = JSON.stringify(DraftChange.parse(change));
    expect(DraftChange.parse(JSON.parse(kept))).toEqual(change);
  });

  it.each([
    ['of a kind there is not', { kind: 'publish', params: { courseId }, body: {} }],
    ['without its lesson', { kind: 'lesson', params: { courseId }, body: title }],
    [
      'with the text of another',
      { kind: 'page', params: { courseId, pageId: courseId }, body: title },
    ],
  ])('is refused %s', (_name, change) => {
    expect(DraftChange.safeParse(change).success).toBe(false);
  });
});
