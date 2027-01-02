import { type Request, type Response } from 'express';
import { z } from 'zod';
import { CourseParams, Gradebook, GradebookQuery } from '@open-lms/contracts';
import { recordLearnersFile, type Database } from '@open-lms/db';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { decodeCursor, encodeCursor } from '../people/cursor.js';
import { rulesOf } from '../progress/course-grades.js';
import { gradebookFile, gradebookPage } from '../progress/gradebook.js';

// As the course's own report: who reads only some teams gets the people in them, and nobody else.
const ACCESS = overUnits('progress.read');

export function registerGradebookRoutes(api: Api, db: () => Database): void {
  /** The people of a course with their score in each lesson and their course grade. */
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/gradebook',
    access: ACCESS,
    params: CourseParams,
    query: GradebookQuery,
    response: Gradebook,
    errors: ['not_found'],
    handler: async ({ scope, params: { courseId }, query: { cursor, ...query } }) => {
      const after = cursor === undefined ? undefined : decodeCursor(cursor);
      const page = await gradebookPage(db(), { scope, courseId, ...query, after });
      const { enabled, lessons, id, title } = page.course;
      const nextCursor = page.next && encodeCursor(page.next);
      const rules = rulesOf(page.course);
      return { course: { id, title }, enabled, lessons, ...rules, items: page.people, nextCursor };
    },
  });

  /** The same for everyone in it, as one file. That one took it is recorded. */
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/gradebook/export',
    access: ACCESS,
    params: CourseParams,
    response: z.string(),
    sends: [CSV_TYPE],
    statuses: [200],
    send: (csv: string, _req: Request, res: Response) =>
      Promise.resolve(sendCsv(res, 'gradebook.csv', csv)),
    cacheControl: 'no-store',
    errors: ['not_found'],
    handler: async ({ principal, scope, params: { courseId }, requestId }) => {
      const { csv, rows } = await gradebookFile(db(), { scope, courseId });
      const details = { filter: 'all' as const, rows: String(rows) };
      await recordLearnersFile(db(), actorOf(principal, requestId), courseId, details);
      return csv;
    },
  });
}
