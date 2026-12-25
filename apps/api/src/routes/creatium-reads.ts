import {
  CreatiumCost,
  CreatiumCostQuery,
  type CreatiumCourse,
  CreatiumCourseList,
  CreatiumCoursesQuery,
  CreatiumOptions,
} from '@open-lms/contracts';
import {
  listCreatiumCourses,
  listMadeByCreatium,
  type CreatiumCourseRow,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import {
  CreatiumError,
  readCreatium,
  sendToCreatium,
  type CreatiumCall,
} from '../modules/creatium/call.js';
import { ALL_STEPS, creatiumCall } from '../modules/creatium/courses.js';
import { type Creatium } from '../modules/creatium/settings.js';
import { iso } from './course-shapes.js';
import { COST, DELETED, FAILED, GOING, LIST, OPTIONS, REFUSED } from './creatium-words.js';

const ACCESS = 'courses.manage';
const OPTIONS_MS = 15_000;
type GetDb = () => Database;

export function messageOf({ status, problem, courseId }: CreatiumCourseRow): string {
  if (status === 'failed') {
    return FAILED[problem ?? 'not_made'];
  }
  return status === 'ready' && courseId === null ? DELETED : GOING[status];
}

export const toCourse = (row: CreatiumCourseRow): CreatiumCourse => ({
  id: row.id,
  title: row.title,
  status: row.status,
  courseId: row.status === 'ready' ? row.courseId : null,
  message: messageOf(row),
  createdAt: iso(row.createdAt),
});

export async function connected(
  db: Database,
  creatium: Creatium,
  organisationId: string,
): Promise<CreatiumCall> {
  const call = await creatiumCall(db, creatium, organisationId, OPTIONS_MS);
  if (!call) {
    throw new ApiError('conflict', FAILED.key_missing);
  }
  return call;
}

// Creatium has more to say about each one, which nobody needs here.
const Choices = z.array(z.object({ id: z.coerce.string(), name: z.string() }));

async function optionsFrom(call: CreatiumCall): Promise<CreatiumOptions> {
  return answered(async () => {
    const [themes, presenters] = await Promise.all([
      readCreatium('/assets/slide-templates', call),
      readCreatium('/assets/lesson-presenters', call),
    ]);
    return {
      themes: z.object({ templates: Choices }).parse(themes).templates,
      presenters: z.object({ presenters: Choices }).parse(presenters).presenters,
    };
  });
}

/** Runs a read of Creatium, and says in our words why it failed. */
async function answered<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (err) {
    if (err instanceof CreatiumError && err.reason !== 'unreachable') {
      throw new ApiError('conflict', REFUSED[err.reason]);
    }
    if (err instanceof CreatiumError && (err.status === 400 || err.status === 422)) {
      throw new ApiError('conflict', REFUSED.not_accepted);
    }
    if (err instanceof CreatiumError || err instanceof z.ZodError) {
      const message = 'Creatium did not answer. Try again in a few minutes.';
      throw new ApiError('provider_unavailable', message, undefined, { cause: err });
    }
    throw err;
  }
}

const Estimate = z.object({
  estimate: z.number().nullable(),
  balance: z.number().nullable(),
});
type Estimate = z.infer<typeof Estimate>;

const tokens = (count: number): string => `${Math.ceil(count).toLocaleString('en-US')} tokens`;

function costInWords({ estimate, balance }: Estimate): string {
  if (estimate === null) {
    return 'Creatium could not say what this costs. The price is in the Creatium account.';
  }
  const cost = `About ${tokens(estimate)}. Pictures are charged on top.`;
  if (balance === null) {
    return cost;
  }
  const left = `The organization has ${tokens(balance)}.`;
  return estimate > balance ? `${cost} ${left} That is not enough.` : `${cost} ${left}`;
}

/** The same steps as a course is made with, or the cost would not be the cost. */
const costOf = async (call: CreatiumCall, slideCount: number): Promise<Estimate> => {
  const body = { slideCount, ...ALL_STEPS };
  try {
    return Estimate.parse(await sendToCreatium('/lessons/estimate', { body }, call));
  } catch (err) {
    // A Creatium that does not know the question yet can still make courses.
    if (err instanceof CreatiumError && err.status === 404) {
      return { estimate: null, balance: null };
    }
    throw err;
  }
};

export function registerCreatiumCost(api: Api, db: GetDb, creatium: Creatium): void {
  api.route({
    method: 'get',
    path: '/creatium/cost',
    access: ACCESS,
    query: CreatiumCostQuery,
    response: CreatiumCost,
    errors: ['conflict', 'provider_unavailable'],
    mcp: { name: 'estimate_creatium_course', description: COST, forWriting: true },
    handler: async ({ principal, query }) => {
      const call = await connected(db(), creatium, principal.organisationId);
      const cost = await answered(() => costOf(call, query.slideCount));
      return { ...cost, message: costInWords(cost) };
    },
  });
}

export function registerCreatiumReads(api: Api, db: GetDb, creatium: Creatium): void {
  api.route({
    method: 'get',
    path: '/creatium/options',
    access: ACCESS,
    response: CreatiumOptions,
    errors: ['conflict', 'provider_unavailable'],
    mcp: { name: 'get_creatium_options', description: OPTIONS, forWriting: true },
    handler: async ({ principal }) =>
      optionsFrom(await connected(db(), creatium, principal.organisationId)),
  });
  api.route({
    method: 'get',
    path: '/creatium/courses',
    access: ACCESS,
    query: CreatiumCoursesQuery,
    response: CreatiumCourseList,
    mcp: { name: 'list_creatium_courses', description: LIST, forWriting: true },
    handler: async ({ principal: { organisationId, id }, query: { whose } }) => {
      const rows =
        whose === 'mine'
          ? await listCreatiumCourses(db(), organisationId, id)
          : await listMadeByCreatium(db(), organisationId);
      return { items: rows.map(toCourse) };
    },
  });
}
