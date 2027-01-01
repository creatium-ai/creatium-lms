// Classroom sessions in the mock API: the same paths, permissions, statuses and shapes as the real
// ones (apps/api/src/routes/my-sessions.ts and course-sessions.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AddSessionDateBody,
  ChangeSessionDateBody,
  ChooseSessionBody,
  MarkAttendanceBody,
  type MySessionDate,
  type MySessions,
  type SessionDate,
  type SessionLesson,
  type SessionPerson,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { withItems, type MockEnrolment } from './courses.ts';
import {
  complete,
  courseRefusal,
  NOT_FOUND,
  NOT_VALID,
  ok as told,
  refuse,
  type Answer as LearnerAnswer,
} from './learning.ts';
import { hasMeetingServer, ROOM_URL } from './meeting-server.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import type { Session } from './sessions.ts';

const LESSONS = /^\/courses\/([^/]+)\/sessions(?:\/([^/]+)\/dates)?$/;
const ONE_DATE =
  /^\/courses\/([^/]+)\/session-dates\/([^/]+)(?:\/(people|cancel|attendance|join))?$/;
const CONTROL_PATH = '/__classroom/control';
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const LINK = 'https://meet.example.org/talks';
const id = (last: number): string => `7d7d7d7d-0000-4000-8000-${String(last).padStart(12, '0')}`;

const at = (days: number) => {
  const start = Math.ceil(Date.now() / HOUR) * HOUR + days * DAY;
  return {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 2 * HOUR).toISOString(),
    timeZone: 'Europe/Berlin',
  };
};

const open = (last: number, days: number, more: Partial<MySessionDate>): MySessionDate => ({
  id: id(last),
  ...at(days),
  place: null,
  leader: null,
  canceled: false,
  online: false,
  link: null,
  placesLeft: null,
  mine: null,
  ...more,
});

// By attempt. Someone else has the only place of the last date.
const held = new Map<string, MySessionDate[]>();
const datesOf = (attemptId: string): MySessionDate[] => {
  const dates = held.get(attemptId) ?? [
    open(1, 7, { place: 'Room 4', leader: 'Robin Vale', placesLeft: 8 }),
    open(2, 9, { online: true }),
    open(3, 11, { place: 'Room 9', placesLeft: 0 }),
  ];
  held.set(attemptId, dates);
  return dates;
};

const itemOf = (session: Session, attemptId: string): MockEnrolment | undefined =>
  withItems(session.enrolments).find((one) => one.attempt?.attemptId === attemptId);

const room = ({ placesLeft }: MySessionDate, more: number): number | null =>
  placesLeft === null ? null : placesLeft + more;

const left = (date: MySessionDate): MySessionDate =>
  date.mine === null
    ? date
    : {
        ...date,
        mine: null,
        link: null,
        placesLeft: room(date, date.mine.state === 'going' ? 1 : 0),
      };

const taken = (date: MySessionDate): MySessionDate =>
  date.placesLeft === 0
    ? { ...date, mine: { state: 'waiting', mark: null } }
    : {
        ...date,
        mine: { state: 'going', mark: null },
        link: date.online ? LINK : null,
        placesLeft: room(date, -1),
      };

const mine = (item: MockEnrolment, attemptId: string): MySessions => ({
  dates: datesOf(attemptId),
  canChoose: !item.attempt?.completedAt,
});

/** Undefined once the choice is kept. */
function choose(raw: unknown, attemptId: string): LearnerAnswer | undefined {
  const body = ChooseSessionBody.safeParse(raw);
  if (!body.success) {
    return NOT_VALID;
  }
  const { dateId, waitlist, leaves } = body.data;
  const dates = datesOf(attemptId);
  const canTake = ({ id: one, placesLeft }: MySessionDate) =>
    one === dateId && (placesLeft !== 0 || waitlist);
  if (dateId !== null && !dates.some(canTake)) {
    return refuse(409, 'conflict');
  }
  // Who waits keeps the place they have. Giving up can be about one date of two.
  const waits = dates.some((date) => date.id === dateId && date.placesLeft === 0);
  const stays = ({ id: one, mine: has }: MySessionDate) =>
    dateId === null ? leaves !== undefined && one !== leaves : waits && has?.state === 'going';
  held.set(
    attemptId,
    dates.map((date) => {
      if (date.id === dateId) {
        return taken(date);
      }
      return stays(date) ? date : left(date);
    }),
  );
  return undefined;
}

/** Reads the dates of a lesson, or chooses one of them. */
export function answerMySessions(
  session: Session,
  attemptId: string,
  sent?: { body: unknown },
): LearnerAnswer {
  const item = itemOf(session, attemptId);
  const refused = courseRefusal(item);
  if (refused || item?.course.content?.kind !== 'session') {
    return refused ?? NOT_FOUND;
  }
  if (!sent) {
    return told(mine(item, attemptId));
  }
  return choose(sent.body, attemptId) ?? told(mine(item, attemptId));
}

/** The first date is in the meeting room, and goes on now. */
export function openRoom(session: Session, itemId: string): void {
  const item = withItems(session.enrolments).find(({ course }) => course.id === itemId);
  const attemptId = item?.attempt?.attemptId;
  if (attemptId === undefined) {
    throw new Error('mock: this lesson was not opened');
  }
  const now = Date.now();
  const times = {
    startsAt: new Date(now - HOUR).toISOString(),
    endsAt: new Date(now + HOUR).toISOString(),
  };
  const mine = { state: 'going', mark: null } as const;
  const [first, ...others] = datesOf(attemptId);
  held.set(attemptId, [
    { ...first, ...times, place: null, online: true, meetingRoom: true, mine },
    ...others,
  ]);
}

/** The way into the room of a date, for who has a place on it. */
export function joinRoom(attemptId: string, dateId: string): LearnerAnswer {
  const date = datesOf(attemptId).find((one) => one.id === dateId);
  return date?.meetingRoom ? told({ url: ROOM_URL }) : NOT_FOUND;
}

/** A trainer says the learner was there, from somewhere the test does not look. */
export function markPresent(session: Session, itemId: string): void {
  const item = withItems(session.enrolments).find(({ course }) => course.id === itemId);
  const attempt = item?.attempt;
  if (!item || !attempt) {
    throw new Error('mock: this lesson was not opened');
  }
  const dates = datesOf(attempt.attemptId).map((date) =>
    date.mine?.state === 'going' ? { ...date, mine: { ...date.mine, mark: 'present' } } : date,
  );
  held.set(attempt.attemptId, dates as MySessionDate[]);
  complete(item, attempt, new Date().toISOString());
}

/** One lesson with its dates, for whoever works on the course. By token. */
interface Classroom {
  courseId: string;
  lesson: SessionLesson;
  people: SessionPerson[];
}
const classrooms = new Map<string, Classroom>();

const person = (last: number, name: string): SessionPerson => ({
  signUpId: id(last),
  learner: { id: id(last + 50), name, email: null },
  state: 'going',
  mark: null,
  canMark: true,
});

const sample = (courseId: string): Classroom => ({
  courseId,
  lesson: {
    id: id(10),
    title: 'Practice day',
    signedUp: 0,
    coming: [],
    past: [
      {
        id: id(11),
        ...at(-1),
        place: 'Room 4',
        link: null,
        leader: null,
        canceled: false,
        places: 8,
        revision: 0,
        going: 2,
        waiting: 0,
      },
    ],
  },
  people: [person(21, 'Ada Lindqvist'), person(22, 'Kofi Mensah')],
});

/** The same date in the meeting room, going on now. The first person went in. */
function goingOn({ lesson, people, ...rest }: Classroom): Classroom {
  const now = Date.now();
  const times = {
    startsAt: new Date(now - HOUR).toISOString(),
    endsAt: new Date(now + HOUR).toISOString(),
  };
  const past = lesson.past.map((date) => ({ ...date, ...times, place: null, meetingRoom: true }));
  const joined = people.map((one, index) => (index === 0 ? { ...one, joined: true } : one));
  return { ...rest, lesson: { ...lesson, past }, people: joined };
}

const done = (dateId: string): Answer => ({ status: 200, body: { id: dateId } });

function addDate({ lesson }: Classroom, raw: unknown): Answer {
  const body = AddSessionDateBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  lesson.coming.push({ ...body.data, canceled: false, revision: 0, going: 0, waiting: 0 });
  return done(body.data.id);
}

function changeDate(date: SessionDate, raw: unknown): Answer {
  const body = ChangeSessionDateBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  if (body.data.revision !== date.revision) {
    return failure('conflict');
  }
  Object.assign(date, body.data, { revision: date.revision + 1 });
  return done(date.id);
}

function mark({ people }: Classroom, raw: unknown): Answer {
  const body = MarkAttendanceBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { signUpId, mark: given } = body.data;
  const marked = people.filter((one) =>
    signUpId === undefined ? one.mark === null : one.signUpId === signUpId,
  );
  marked.forEach((one) => void (one.mark = given));
  return { status: 200, body: { marked: marked.length } };
}

async function onDate(room: Classroom, req: IncomingMessage, path: string[]): Promise<Answer> {
  const [, , dateId, asked] = path;
  const { coming, past } = room.lesson;
  const date = [...coming, ...past].find((one) => one.id === dateId);
  if (!date) {
    return failure('not_found');
  }
  switch (asked) {
    case 'people':
      return { status: 200, body: { items: date.going > 0 ? room.people : [], nextCursor: null } };
    case 'attendance':
      return mark(room, await readJson(req));
    case 'join':
      return date.meetingRoom ? { status: 200, body: { url: ROOM_URL } } : failure('not_found');
    case 'cancel':
      date.canceled = true;
      return done(date.id);
    default:
      return changeDate(date, await readJson(req));
  }
}

const roomOf = (token: string, courseId: string | undefined): Classroom | undefined => {
  const kept = classrooms.get(token);
  return kept?.courseId === courseId ? kept : undefined;
};

async function inCourse(
  req: IncomingMessage,
  { pathname }: URL,
  { token, ...may }: { token: string; canPlan: boolean; canSeePeople: boolean },
): Promise<Answer> {
  const ofDate = ONE_DATE.exec(pathname);
  if (ofDate) {
    const room = roomOf(token, ofDate[1]);
    const asksPeople = ['people', 'attendance', 'join'].includes(ofDate[3] ?? '');
    if (!(asksPeople ? may.canSeePeople : may.canPlan)) {
      return failure('forbidden');
    }
    return room ? onDate(room, req, [...ofDate]) : failure('not_found');
  }
  const ofLesson = LESSONS.exec(pathname);
  const room = roomOf(token, ofLesson?.[1]);
  if (ofLesson?.[2] === undefined) {
    const lessons = room ? [room.lesson] : [];
    const hasMeetingRoom = hasMeetingServer(token);
    return { status: 200, body: { lessons, ...may, canMark: may.canSeePeople, hasMeetingRoom } };
  }
  return room ? addDate(room, await readJson(req)) : failure('not_found');
}

async function answerCourse(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const permissions = permissionsNow(caller.token);
  const canPlan = permissions.includes('courses.manage');
  const canSeePeople = permissions.includes('progress.read');
  if (!canPlan && !canSeePeople) {
    return failure('forbidden');
  }
  return inCourse(req, url, { token: caller.token, canPlan, canSeePeople });
}

export const isClassroomPath = (pathname: string): boolean =>
  LESSONS.test(pathname) || ONE_DATE.test(pathname) || pathname === CONTROL_PATH;

/** Answers a trainer, or a test that wants a date with people in a course. */
export async function answerClassroom(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const { courseId, inRoom } = (await readJson(req)) as { courseId: string; inRoom?: boolean };
    const room = sample(courseId);
    classrooms.set(url.searchParams.get('token') ?? '', inRoom ? goingOn(room) : room);
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, await answerCourse(req, url));
}
