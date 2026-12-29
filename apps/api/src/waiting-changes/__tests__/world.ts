import { type Role, type WaitingChange } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import type { OpenTestDb } from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';
import { openDraftWorld } from '../../mcp/__tests__/draft-world.js';

const { courses } = schema;

/** Assistants that ask, and people who decide in the web app, each with the whole API as it runs. */
export async function openWaitingWorld(on?: () => Promise<OpenTestDb>) {
  const w = await openDraftWorld(on ? { on } : {});
  const capture = captureLogs();
  const logger = createLogger({ service: 'api', destination: capture.stream });

  const change = (courseId: string, values: Partial<typeof courses.$inferInsert>) =>
    w.db.update(courses).set(values).where(eq(courses.id, courseId));

  /** A published course: two modules, with a link and a written page in the first. */
  async function live(organisationId = w.org) {
    const course = await w.draft(organisationId);
    await change(course.courseId, { published: true });
    return course;
  }

  async function personOf(role: Role = 'author', organisationId = w.org) {
    const principal = await seedPrincipal(w.t, organisationId, role);
    const app = createApp({ db: w.db, authenticate: signedInAs(principal), logger });
    const at = (courseId: string) => `/courses/${courseId}/waiting-changes`;
    const list = (courseId: string) => request(app).get(at(courseId));
    const decide = (action: 'apply' | 'discard', courseId: string, id: string) =>
      request(app).post(`${at(courseId)}/${id}/${action}`);
    const waiting = async (courseId: string) =>
      (await list(courseId)).body.changes as WaitingChange[];
    return { id: principal.id, app, list, decide, waiting };
  }

  return { ...w, live, change, personOf, webLog: capture.lines };
}
export type WaitingWorld = Awaited<ReturnType<typeof openWaitingWorld>>;
