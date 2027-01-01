import 'server-only';
import {
  ChangeCourseGroupBody,
  ChangeCourseGroupSetBody,
  CourseParams,
  CoursePeopleQuery,
  DeleteCourseGroupQuery,
  NewCourseGroupBody,
  NewCourseGroupSetBody,
  SplitCourseBody,
  SplitCourseQuery,
  type CourseGroups,
  type CoursePerson,
} from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiFailure, ApiResult } from '../../../../_api/admin-call';
import * as api from '../../../../_api/course-groups';

/** What the API says of a refusal by its path, and the reasons any change can have. */
const SAID = [
  'name_taken',
  'too_many',
  'people_gone',
  'too_many_people',
  'too_few_people',
  'set_used',
] as const;
const CHANGED = ['name', 'people', 'groupIds'];

export type Why =
  | (typeof SAID)[number]
  | 'changed'
  | 'signed_out'
  | 'forbidden'
  | 'gone'
  | 'unreachable'
  | 'failed';

export type Refused = { kind: 'refused'; why: Why };
export type Answer<T> = { kind: 'ok'; data: T } | Refused;

/** A person of the course, to put in a group. */
export interface Member {
  id: string;
  name: string;
  /** Said only under a name. */
  email?: string;
  inGroup: boolean;
}
export interface PeoplePage {
  people: Member[];
  next: string | null;
}
export interface SplitInto {
  name: string;
  people: { id: string; name: string }[];
}

const refused = (why: Why): Refused => ({ kind: 'refused', why });

function whyConflict(paths: readonly string[] = []): Why {
  const said = SAID.find((why) => paths.includes(why));
  return said ?? (paths.some((path) => CHANGED.includes(path)) ? 'changed' : 'failed');
}

function whyOf(failure: ApiFailure): Why {
  switch (failure.kind) {
    case 'signed_out':
    case 'account':
      return 'signed_out';
    case 'forbidden':
      return 'forbidden';
    case 'not_found':
      return 'gone';
    case 'conflict':
      return whyConflict(failure.paths);
    case 'unavailable':
    case 'unreadable':
      return 'unreachable';
    default:
      return 'failed';
  }
}

async function answerOf<T, R>(
  sent: Promise<ApiResult<T>>,
  toData: (data: T) => R,
): Promise<Answer<R>> {
  const answer = await sent;
  return answer.ok ? { kind: 'ok', data: toData(answer.data) } : refused(whyOf(answer));
}
const nothing = () => null;

/** Runs the call with what was sent once it has the right shape. */
function withInput<S extends z.ZodType, T>(
  shape: S,
  input: unknown,
  call: (read: z.output<S>) => Promise<Answer<T>>,
): Promise<Answer<T>> {
  const read = shape.safeParse(input);
  return read.success ? call(read.data) : Promise.resolve(refused('failed'));
}

const Course = CourseParams.shape.courseId;
const Id = z.guid();

export const readGroups = (courseId: unknown): Promise<Answer<CourseGroups>> =>
  withInput(Course, courseId, (id) => answerOf(api.loadCourseGroups(id), (data) => data));

const toMember = ({ id, displayName, email, inGroup }: CoursePerson): Member => ({
  id,
  name: displayName ?? email,
  ...(displayName === null ? {} : { email }),
  inGroup,
});

const PAGE = '50';
const Asked = z.object({
  courseId: Course,
  asked: CoursePeopleQuery.pick({ q: true, groupId: true, cursor: true }),
});

export const findPeople = (courseId: unknown, asked: unknown): Promise<Answer<PeoplePage>> =>
  withInput(Asked, { courseId, asked }, (read) => {
    const given = Object.entries(read.asked).filter((one): one is [string, string] => !!one[1]);
    const query = new URLSearchParams([...given, ['limit', PAGE]]).toString();
    return answerOf(api.fetchCoursePeople(read.courseId, query), ({ items, nextCursor }) => ({
      people: items.map(toMember),
      next: nextCursor,
    }));
  });

export async function saveGroup(
  courseId: unknown,
  groupId: unknown,
  change: ChangeCourseGroupBody,
): Promise<Answer<null>> {
  if (groupId !== null) {
    const Sent = z.object({ course: Course, id: Id, change: ChangeCourseGroupBody });
    return withInput(Sent, { course: courseId, id: groupId, change }, (read) =>
      answerOf(api.changeCourseGroup(read.course, read.id, read.change), nothing),
    );
  }
  const Sent = z.object({ course: Course, group: NewCourseGroupBody });
  const group = { name: change.name, personIds: change.add };
  return withInput(Sent, { course: courseId, group }, (read) =>
    answerOf(api.addCourseGroup(read.course, read.group), nothing),
  );
}

export function removeGroup(
  courseId: unknown,
  group: { id: unknown; people: unknown },
): Promise<Answer<null>> {
  const people = DeleteCourseGroupQuery.shape.people.unwrap();
  const Sent = z.object({ course: Course, id: Id, people });
  return withInput(Sent, { course: courseId, id: group.id, people: group.people }, (read) =>
    answerOf(api.deleteCourseGroup(read.course, read.id, read.people), nothing),
  );
}

export function previewSplit(courseId: unknown, into: unknown): Promise<Answer<SplitInto[]>> {
  const Sent = z.object({ course: Course, into: SplitCourseQuery.shape.into });
  return withInput(Sent, { course: courseId, into }, (read) =>
    answerOf(api.fetchSplit(read.course, read.into), ({ groups }) =>
      groups.map(({ name, people }) => ({
        name,
        people: people.map(({ id, displayName, email }) => ({ id, name: displayName ?? email })),
      })),
    ),
  );
}

export function sendSplit(courseId: unknown, groups: unknown): Promise<Answer<null>> {
  const Sent = z.object({ course: Course, body: SplitCourseBody });
  return withInput(Sent, { course: courseId, body: { groups } }, (read) =>
    answerOf(api.saveSplit(read.course, read.body), nothing),
  );
}

export function saveSet(courseId: unknown, setId: unknown, change: unknown): Promise<Answer<null>> {
  if (setId !== null) {
    const Sent = z.object({ course: Course, id: Id, change: ChangeCourseGroupSetBody });
    return withInput(Sent, { course: courseId, id: setId, change }, (read) =>
      answerOf(api.changeGroupSet(read.course, read.id, read.change), nothing),
    );
  }
  const Sent = z.object({ course: Course, set: NewCourseGroupSetBody });
  return withInput(Sent, { course: courseId, set: change }, (read) =>
    answerOf(api.addGroupSet(read.course, read.set), nothing),
  );
}

export const removeSet = (courseId: unknown, setId: unknown): Promise<Answer<null>> =>
  withInput(z.object({ course: Course, id: Id }), { course: courseId, id: setId }, (read) =>
    answerOf(api.deleteGroupSet(read.course, read.id), nothing),
  );
