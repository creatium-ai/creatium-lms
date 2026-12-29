import {
  CourseParams,
  DraftLessonParams,
  DraftPageParams,
  GroupParams,
  ModuleParams,
  OrgUnitParams,
  PageParams,
  PersonParams,
} from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { testApp } from '../../__tests__/test-app.js';
import { overUnits, type Access, type Api } from '../route.js';

const Ok = z.object({ ok: z.boolean() });
const ok = () => ({ ok: true });
const FLAG = { name: 'my_thing', description: 'Reads my thing.' };

interface Declared {
  method?: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path?: string;
  access?: Access;
  mcp?: { name: string; description: string; writes?: true | 'edit' };
}

const declare =
  ({ method = 'get', path = '/thing', access = 'signed-in', mcp = FLAG }: Declared) =>
  (api: Api) => {
    api.route({ method, path, access, response: Ok, handler: ok, mcp });
  };

const declareAll =
  (...routes: Declared[]) =>
  (api: Api) => {
    for (const route of routes) {
      declare(route)(api);
    }
  };

describe('the mcp flag', () => {
  it('is kept in the list of routes, and the route is offered as a tool', () => {
    const { api } = testApp(declare({}));
    expect(api.routes).toEqual([{ method: 'get', path: '/thing', access: 'signed-in', mcp: FLAG }]);
    expect(api.tools.map((tool) => tool.mcp.name)).toEqual(['my_thing']);
  });

  it('leaves routes without it out of the tools', () => {
    const { api } = testApp((a) =>
      a.route({ method: 'get', path: '/plain', access: 'signed-in', response: Ok, handler: ok }),
    );
    expect(api.tools).toEqual([]);
  });

  it('is refused on a route that answers with something other than JSON', () => {
    const send = () => Promise.resolve();
    const file = { method: 'get', path: '/file', access: 'signed-in', mcp: FLAG } as const;
    expect(() => testApp((api) => api.route({ ...file, response: Ok, handler: ok, send }))).toThrow(
      'an MCP tool answers with JSON only',
    );
  });

  it.each(['post', 'put', 'patch', 'delete'] as const)('is refused on a %s route', (method) => {
    expect(() => testApp(declare({ method }))).toThrow(/only GET routes/);
  });

  const WRITES = { ...FLAG, writes: true } as const;

  it('is allowed on a POST route that says it writes and needs a permission', () => {
    const write = declare({ method: 'post', access: 'courses.manage', mcp: WRITES });
    expect(() => testApp(write)).not.toThrow();
  });

  it.each(['put', 'patch', 'delete'] as const)('is refused on a %s route that writes', (method) => {
    const write = declare({ method, access: 'courses.manage', mcp: WRITES });
    expect(() => testApp(write)).toThrow(/only GET routes/);
  });

  it('is refused on a route that writes for anybody signed in', () => {
    expect(() => testApp(declare({ method: 'post', mcp: WRITES }))).toThrow(/need a permission/);
  });

  it('is refused on a GET route that says it writes', () => {
    expect(() => testApp(declare({ mcp: WRITES }))).toThrow(/cannot be a tool that writes/);
  });

  it('is refused on a public route', () => {
    expect(() => testApp(declare({ access: 'public' }))).toThrow(/needs sign-in/);
  });

  it.each(['/units/:unitId/members', '/people/:id'])(
    'is refused on %s, a path with a param',
    (path) => {
      expect(() => testApp(declare({ path }))).toThrow(/path param/);
    },
  );

  it('is allowed on a route that needs a permission', () => {
    expect(() => testApp(declare({ access: 'progress.read' }))).not.toThrow();
  });

  it.each(['ab', 'My_thing', '1thing', 'my-thing', 'my thing', `a${'b'.repeat(64)}`])(
    'refuses the tool name %j',
    (name) => {
      expect(() => testApp(declare({ mcp: { ...FLAG, name } }))).toThrow(/tool name/);
    },
  );

  it.each(['abc', 'get_my_learning_profile', `a${'b'.repeat(63)}`])(
    'accepts the tool name %j',
    (name) => {
      expect(() => testApp(declare({ mcp: { ...FLAG, name } }))).not.toThrow();
    },
  );

  it('rejects a duplicated name on the same route', () => {
    expect(() =>
      testApp((api) =>
        api.route({
          method: 'get',
          path: '/me',
          access: 'signed-in',
          response: Ok,
          handler: ok,
          mcp: [FLAG, FLAG],
        }),
      ),
    ).toThrow(/already used/);
  });

  it('rejects a course path without validated course params', () => {
    expect(() => testApp(declare({ path: '/me/courses/:courseId' }))).toThrow(/path param/);
  });

  it('rejects a query that could shadow the course ID', () => {
    expect(() =>
      testApp((api) =>
        api.route({
          method: 'get',
          path: '/me/courses/:courseId',
          access: 'signed-in',
          params: CourseParams,
          query: z.object({ courseId: z.string() }),
          response: Ok,
          handler: ok,
          mcp: FLAG,
        }),
      ),
    ).toThrow(/path param/);
  });

  const DRAFT = '/courses/:courseId/draft';
  const ALLOWED = [
    ['/me/courses/:courseId', 'signed-in', CourseParams],
    ['/courses/:courseId/content', 'courses.manage', CourseParams],
    ['/lesson-pages/:pageId/markdown', 'courses.manage', PageParams],
    ['/people/:id', overUnits('people.read'), PersonParams],
    ['/groups/:id/members', 'people.read', GroupParams],
    ['/org-units/:id/members', overUnits('people.read'), OrgUnitParams],
    ['/progress/courses/:courseId/learners', overUnits('progress.read'), CourseParams],
    ['/progress/people/:id/courses', overUnits('progress.read'), PersonParams],
  ] as const;
  const ALLOWED_CHANGES = [
    [`${DRAFT}/details`, CourseParams],
    [`${DRAFT}/modules`, CourseParams],
    [`${DRAFT}/modules/:moduleId`, ModuleParams],
    [`${DRAFT}/page-lessons`, CourseParams],
    [`${DRAFT}/link-lessons`, CourseParams],
    [`${DRAFT}/lessons/:lessonId`, DraftLessonParams],
    [`${DRAFT}/pages/:pageId`, DraftPageParams],
  ] as const;
  const read = (path: string, access: Access, params?: z.ZodType, query?: z.ZodType) => () =>
    testApp((api) => {
      const input = { params, query };
      api.route({ method: 'get', path, access, ...input, response: Ok, handler: ok, mcp: FLAG });
    });

  it.each(ALLOWED)('is allowed on %s, with its own access and ids', (path, access, params) => {
    expect(read(path, access, params)).not.toThrow();
    expect(read(path, access, params, z.object({ from: z.string() }))).not.toThrow();
  });

  it.each(ALLOWED)('is refused on %s with anything else', (path, access, params) => {
    const other = access === 'signed-in' ? 'courses.manage' : 'signed-in';
    const [name] = Object.keys(params.shape);
    for (const declared of [
      read(path, other, params),
      read(path, access),
      read(path, access, z.object({ [name]: z.string() })),
      read(path, access, params, z.object({ [name]: z.string() })),
      read(path, access, params, z.string()),
      read(`${path}/more`, access, params),
    ]) {
      expect(declared).toThrow(/path param/);
    }
  });

  it('is refused on the read of a person for another right, or one over the whole company', () => {
    for (const access of [overUnits('progress.read'), 'people.read'] as const) {
      expect(read('/people/:id', access, PersonParams)).toThrow(/path param/);
    }
  });

  interface Change {
    access?: Access;
    params?: z.ZodType;
    body?: z.ZodType;
    mcp?: Declared['mcp'];
  }
  const EDITS = { ...FLAG, writes: 'edit' } as const;
  const change =
    (path: string, { access = 'courses.manage', params, body, mcp = EDITS }: Change) =>
    () =>
      testApp((api) => {
        const input = { params, body, response: Ok, handler: ok, mcp };
        api.route({ method: 'post', path, access, ...input });
      });

  it.each(ALLOWED_CHANGES)('is allowed on a change to a draft at %s', (path, params) => {
    const body = z.strictObject({ title: z.string() });
    expect(change(path, { params, body })).not.toThrow();
  });

  it.each(ALLOWED_CHANGES)('is refused on %s with anything else', (path, params) => {
    for (const declared of [
      change(path, { params, access: 'progress.read' }),
      change(path, {}),
      change(path, { params: z.object({ courseId: z.string() }) }),
      change(path, { params, body: z.strictObject({ courseId: z.string() }) }),
      change(`${path}/more`, { params }),
      // Who agreed to new drafts did not agree to this.
      change(path, { params, mcp: WRITES }),
      read(path, 'courses.manage', params),
    ]) {
      expect(declared).toThrow(/path param/);
    }
  });

  it.each(['publish', 'delete', 'enrolments', 'draft'])(
    'is refused on a change at /courses/:courseId/%s, which nobody allowed',
    (what) => {
      const path = `/courses/:courseId/${what}`;
      expect(change(path, { params: CourseParams })).toThrow(/path param/);
    },
  );

  it.each(['/courses/:courseId', '/courses/:courseId/modules'])(
    'is refused on %s, which nobody allowed, even with the ids of a course',
    (path) => {
      expect(read(path, 'courses.manage', CourseParams)).toThrow(/path param/);
    },
  );

  it('refuses a tool name two routes share', () => {
    const twice = declareAll({ path: '/one' }, { path: '/two' });
    expect(() => testApp(twice)).toThrow(/already used/);
  });
});
