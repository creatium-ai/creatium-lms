import { type Database, meetingServerSummary } from '@open-lms/db';
import { type CourseFile } from './format.js';

type Lesson = NonNullable<CourseFile['modules']>[number]['lessons'][number];

/** A date has to be somewhere. Its author gives the real place, or a link, in the new course. */
export const PLACE_TO_COME = 'To be announced';

/** What had dates to come in a meeting room, by the names an author knows it by. */
const inRooms = ({ modules }: CourseFile) =>
  (modules ?? []).flatMap((module) =>
    module.lessons
      .filter(
        ({ content }) =>
          content.kind === 'session' &&
          content.dates.some((date) => date.meetingRoom && Date.parse(date.startsAt) > Date.now()),
      )
      .map(({ title }) => ({ module: module.title, title })),
  );

function withoutRoom(lesson: Lesson): Lesson {
  const { content } = lesson;
  if (content.kind !== 'session') {
    return lesson;
  }
  const dates = content.dates.map(({ meetingRoom, ...date }) =>
    meetingRoom ? { ...date, place: date.place ?? PLACE_TO_COME } : date,
  );
  return { ...lesson, content: { ...content, dates } };
}

/** The course as this company can have it: with no meeting server, its dates are in no room. */
export async function withRoomsHere(
  db: Database,
  organisationId: string,
  course: CourseFile,
): Promise<{ course: CourseFile; roomsLeftOut?: ReturnType<typeof inRooms> }> {
  const roomsLeftOut = inRooms(course);
  if (roomsLeftOut.length === 0 || (await meetingServerSummary(db, organisationId))) {
    return { course };
  }
  const modules = course.modules?.map((module) => ({
    ...module,
    lessons: module.lessons.map(withoutRoom),
  }));
  return { course: { ...course, modules: modules ?? null }, roomsLeftOut };
}
