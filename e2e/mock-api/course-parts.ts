// Modules and lessons of another course, copied into one, as the real API does it.
import { randomUUID } from 'node:crypto';
import {
  AddCoursePartsBody,
  type Course,
  type CourseItem,
  type CourseModule,
} from '@open-lms/contracts';
import { keepModules, readModules } from './admin-modules.ts';
import { failure, type Answer } from './answers.ts';
import { publishedMeanwhile } from './published-meanwhile.ts';

/** `module`: the one a single lesson is taken out of. It stays hidden, and closed until its day. */
const copyOf = (item: CourseItem, module: Partial<CourseModule> = {}): CourseItem => ({
  ...structuredClone(item),
  id: randomUUID(),
  started: false,
  ...(module.hidden ? { hidden: true } : {}),
  ...(!item.opens && module.opens ? { opens: module.opens } : {}),
  ...(!item.opensFor && module.opensFor ? { opensFor: module.opensFor } : {}),
});

const inTheWay = (code: 'not_found' | 'conflict', path: string): Answer =>
  failure(code, [{ path, message: 'mock: copying parts' }]);

/** `courseOf` finds a course of the company that is not deleted. */
export function addCourseParts(
  token: string,
  { course, moduleId }: { course: Course; moduleId?: string },
  sent: unknown,
  courseOf: (id: string) => Course | undefined,
): Answer {
  const body = AddCoursePartsBody.safeParse(sent);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { fromCourseId, fromRevision, moduleIds, itemIds, revision, wasPublished } = body.data;
  const into = readModules(token, course, false);
  const home = into.modules.find(({ id }) => id === moduleId);
  if (!home) {
    return failure('not_found');
  }
  if (into.revision !== revision) {
    return failure('modules_changed');
  }
  if (course.published && !wasPublished) {
    return publishedMeanwhile();
  }
  const source = fromCourseId === course.id ? undefined : courseOf(fromCourseId);
  if (!source) {
    return inTheWay('not_found', 'body.fromCourseId');
  }
  const from = readModules(token, source, false);
  if (from.revision !== fromRevision) {
    return inTheWay('conflict', 'body.fromRevision');
  }
  const isWhole = ({ id }: { id: string }) => moduleIds.includes(id);
  const lessons = from.modules
    .filter((module) => !isWhole(module))
    .flatMap((module) =>
      module.items.filter(({ id }) => itemIds.includes(id)).map((item) => copyOf(item, module)),
    );
  const added = from.modules.filter(isWhole).map((module) => ({
    ...module,
    id: randomUUID(),
    items: module.items.map((item) => copyOf(item)),
  }));
  home.items.push(...lessons);
  const modules = [...into.modules, ...added];
  return keepModules(token, course, { revision: revision + 1, modules });
}
