import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseModules } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { LMS, TOOL } from '../../__tests__/lti-tool.js';
import { openToolWorld, type ToolWorld } from './launched-learner.js';

// More lessons with one tool than a page of its score columns holds.
const LESSONS = 105;

interface Item {
  id: string;
  label: string;
  resourceLinkId: string;
}

let w: ToolWorld;
let token: string;
let container: string;
let lessons: string[];

beforeAll(async () => {
  w = await openToolWorld();
  const { body } = await w.admin.call('post', '/admin/lti/tools', w.tool.registration());
  const { id: toolId, platform } = body as { id: string; platform: { clientId: string } };
  const courseId = await courseOf(toolId);
  // One for each lesson, as the first learner who opens it makes them.
  const ofLesson = (itemId: string) => ({ organisationId: w.org, toolId, itemId });
  // Some at one moment and some later, with the end of a page among either.
  await w.db.insert(schema.ltiLineItems).values(lessons.slice(0, 50).map(ofLesson));
  for (const lesson of lessons.slice(50)) {
    await w.db.insert(schema.ltiLineItems).values(ofLesson(lesson));
  }
  container = `${LMS}/lti/contexts/${courseId}/line-items`;
  const signed = await w.tool.assertion(platform.clientId);
  const asked = await w.tool.askToken(signed, lti.AGS_SCOPES.lineItemReadOnly);
  token = (asked.body as { access_token: string }).access_token;
});
afterAll(() => w.close());

async function courseOf(toolId: string): Promise<string> {
  const { body } = await w.admin.call('post', '/courses', { title: 'Sales calls' });
  const { id } = body as { id: string };
  const items = Array.from({ length: LESSONS }, (_, n) => ({
    title: `Call ${n + 1}`,
    content: { kind: 'lti', toolId, url: `${TOOL}/launch` },
  }));
  // A module holds 100 lessons at most, a course 200.
  const modules = [
    { title: 'One', items: items.slice(0, 60) },
    { title: 'Two', items: items.slice(60) },
  ];
  const saved = await w.admin.call('put', `/courses/${id}/modules`, { revision: 0, modules });
  lessons = CourseModules.parse(saved.body).modules.flatMap((one) =>
    one.items.map((item) => item.id),
  );
  return id;
}

// A tool asks for the address as it was given, and changes nothing in it.
async function read(url: string) {
  expect(url.startsWith(`${LMS}/`)).toBe(true);
  const path = url.slice(new URL(url).origin.length);
  const res = await w.tool.raw().get(path).set('Authorization', `Bearer ${token}`);
  const next = /^<([^>]+)>; rel="next"$/.exec(res.headers.link ?? '')?.[1];
  return { status: res.status, items: JSON.parse(res.text) as Item[], next };
}

async function readAll(first: string) {
  const pages: Item[][] = [];
  for (let url: string | undefined = first; url;) {
    const { items, next } = await read(url);
    pages.push(items);
    url = next;
  }
  return pages;
}

const lessonsOf = (pages: Item[][]) =>
  pages
    .flat()
    .map(({ resourceLinkId }) => resourceLinkId)
    .sort();

describe('the score columns of a course with many lessons', () => {
  it('are all found by a tool that follows the pages', async () => {
    const pages = await readAll(container);
    expect(lessonsOf(pages)).toEqual([...lessons].sort());
    expect(pages.map(({ length }) => length)).toEqual([100, 5]);
  });

  it('keep the size the tool asked for on every page', async () => {
    const pages = await readAll(`${container}?limit=40`);
    expect(lessonsOf(pages)).toEqual([...lessons].sort());
    expect(pages.map(({ length }) => length)).toEqual([40, 40, 25]);
  });

  it.each([
    ['all fit', () => `limit=${LESSONS}`],
    ['only one lesson was asked for', () => `limit=1&resource_link_id=${lessons[0]}`],
    ['nothing matches', () => 'tag=grade'],
  ])('name no next page when %s', async (_when, query) => {
    const { status, next } = await read(`${container}?${query()}`);
    expect([status, next]).toEqual([200, undefined]);
  });

  it('refuse a page they never gave out', async () => {
    const { status } = await read(`${container}?cursor=second`);
    expect(status).toBe(400);
  });
});
