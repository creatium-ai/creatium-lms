import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

/** An emoji is two parts in a text. Here only the first one is left. */
const HALF = 'bad \ud800 end';
const PAGE = 'https://quiz.example.org/lti/launch';
const TOOL = {
  name: 'Quiz',
  loginUrl: PAGE,
  redirectUris: [PAGE],
  targetLinkUri: PAGE,
  key: { kind: 'jwks_url', url: PAGE },
  custom: {},
  allowedFields: [],
};
const LINK = { kind: 'link', url: 'https://example.org/a', completionRule: 'on_open' };

let w: World;
let admin: Actor;
let course: string;

beforeAll(async () => {
  w = await openWorld({ lti: ltiOptions() });
  admin = await w.actor(['admin']);
  const made = await admin.call('post', '/courses', { title: 'Ropes', category: 'Old' });
  course = (made.body as { id: string }).id;
});
afterAll(() => w.close());

const refusedAt = (path: string) => ({
  status: 400,
  body: { error: { code: 'validation_failed', details: [{ path, message: expect.any(String) }] } },
});

type Case = [
  what: string,
  method: 'post' | 'put' | 'patch',
  path: string,
  body: object,
  at: string,
];

const lesson = (more: object) => ({
  revision: 0,
  modules: [{ title: 'One', items: [{ title: 'A', content: LINK, ...more }] }],
});

describe('half a character in what is sent', () => {
  it.each<Case>([
    ['a new name of a category', 'patch', '/course-categories', { from: 'Old', to: HALF }, 'to'],
    [
      'a value of an outside tool',
      'post',
      '/admin/lti/tools',
      { ...TOOL, custom: { unit: HALF } },
      'custom.unit',
    ],
    [
      'the name of such a value',
      'post',
      '/admin/lti/tools',
      { ...TOOL, custom: { [HALF]: 'a' } },
      'custom',
    ],
    ['the name of a tool', 'post', '/admin/lti/tools', { ...TOOL, name: HALF }, 'name'],
    ['the title of a course', 'post', '/courses', { title: HALF }, 'title'],
    ['an objective', 'post', '/courses', { title: 'A', objectives: ['b', HALF] }, 'objectives.1'],
    ['a title in the library', 'post', '/library-items', { title: HALF, content: LINK }, 'title'],
    ['a learning path', 'post', '/learning-paths', { title: HALF }, 'title'],
    ['a group', 'post', '/groups', { name: HALF }, 'name'],
    ['a team', 'post', '/org-units', { name: HALF, kind: 'team', parentId: null }, 'name'],
    ['a person', 'post', '/people', { email: 'a@example.test', displayName: HALF }, 'displayName'],
    ['one’s own name', 'put', '/me/name', { displayName: HALF }, 'displayName'],
    ['a coach', 'put', '/admin/ai-coach', { isOn: true, name: HALF, url: null }, 'name'],
  ])('is refused in %s, and says where', async (_, method, path, body, at) => {
    expect(await admin.call(method, path, body)).toMatchObject(refusedAt(`body.${at}`));
  });

  it('is refused in the label of a token', async () => {
    const itAdmin = await w.actor(['it_admin']);
    const answer = await itAdmin.call('post', '/admin/scim/tokens', { label: HALF });
    expect(answer).toMatchObject(refusedAt('body.label'));
  });

  it('is refused in a lesson and in the name of a video file', async () => {
    const modules = `/courses/${course}/modules`;
    expect(await admin.call('put', modules, lesson({ description: HALF }))).toMatchObject(
      refusedAt('body.modules.0.items.0.description'),
    );
    const video = { fileName: `${HALF}.mp4`, byteSize: 10 };
    expect(await admin.call('post', `/courses/${course}/video-uploads`, video)).toMatchObject(
      refusedAt('body.fileName'),
    );
  });

  it('is no whole emoji: that is saved', async () => {
    const made = await admin.call('post', '/courses', { title: 'Ropes 🧗' });
    expect(made).toMatchObject({ status: 201, body: { title: 'Ropes 🧗' } });
  });
});

// The bytes of half a character, as a program could write them by hand. A browser does not.
it.each(['/people?q=%ED%A0%80', '/courses?search=%ED%A0%80', '/groups?q=%ED%A0%80'])(
  'finds nothing by half a character in an address: %s',
  async (path) => {
    expect(await admin.call('get', path)).toMatchObject({ status: 200, body: { items: [] } });
  },
);
