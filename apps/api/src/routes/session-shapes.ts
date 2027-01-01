import {
  type MySessionDate,
  type MySessions,
  type SessionDate,
  type SessionDateInFile,
  type SessionLesson,
  type SessionPerson,
} from '@open-lms/contracts';
import {
  type CountedDate,
  type MyDate,
  type MySessionsResult,
  type PersonOnDate,
  type SessionDateRow,
  type SessionDateValues,
  type SessionLessonRow,
} from '@open-lms/db';
import { iso } from './course-shapes.js';

/** A classroom session has nothing to open: what its columns say besides its title. */
export const SESSION_VALUES = {
  kind: 'session',
  contentUrl: null,
  completionRule: 'on_result',
} as const;

const WRITTEN = ['timeZone', 'place', 'link', 'places', 'leader'] as const;

type Written = Pick<SessionDateInFile, (typeof WRITTEN)[number]>;
const written = ({ timeZone, place, link, places, leader }: Written): Written => ({
  timeZone,
  place,
  link,
  places,
  leader,
});

/** Said only where it is so. */
const inRoom = ({ inMeetingRoom }: Pick<SessionDateValues, 'inMeetingRoom'>) =>
  inMeetingRoom ? { meetingRoom: true } : {};

/** What an author sent, or a course file says. */
export const toDateValues = (sent: SessionDateInFile): SessionDateValues => ({
  startsAt: new Date(sent.startsAt),
  endsAt: new Date(sent.endsAt),
  ...written(sent),
  // A page from before the meeting room gives a link and does not speak of the room it replaces.
  inMeetingRoom: sent.link === null ? sent.meetingRoom : false,
});

export const toDateInFile = (date: SessionDateValues): SessionDateInFile => ({
  startsAt: iso(date.startsAt),
  endsAt: iso(date.endsAt),
  ...written(date),
  ...inRoom(date),
});

const shown = ({ id, startsAt, endsAt, timeZone, place, leader, canceledAt }: SessionDateRow) => ({
  id,
  startsAt: iso(startsAt),
  endsAt: iso(endsAt),
  timeZone,
  place,
  leader,
  canceled: canceledAt !== null,
});

const toSessionDate = ({ date, going, waiting }: CountedDate): SessionDate => {
  const { link, places, revision } = date;
  return { ...shown(date), ...inRoom(date), link, places, revision, going, waiting };
};

export const toSessionLesson = ({ coming, past, ...lesson }: SessionLessonRow): SessionLesson => ({
  ...lesson,
  coming: coming.map(toSessionDate),
  past: past.map(toSessionDate),
});

export const toSessionPerson = (
  { signUp, learner, canMark, past }: PersonOnDate,
  callerId: string,
  mayMark: boolean,
): SessionPerson => ({
  signUpId: signUp.id,
  learner: { ...learner, email: learner.name ? null : learner.email },
  state: signUp.state,
  mark: signUp.mark,
  ...(signUp.joinedAt && { joined: true }),
  ...(past && { past }),
  canMark: mayMark && canMark && learner.id !== callerId,
});

/** Whoever waits is before everyone else, so then there is no place to take. */
const placesLeft = ({ date: { places }, going, waiting }: MyDate): number | null => {
  if (places === null) {
    return null;
  }
  return waiting > 0 ? 0 : Math.max(0, places - going);
};

const toMyDate = (mine: MyDate): MySessionDate => {
  const { date } = mine;
  const hasPlace = mine.mine?.state === 'going' && date.canceledAt === null;
  return {
    ...shown(date),
    online: date.link !== null || date.inMeetingRoom,
    link: hasPlace ? date.link : null,
    ...(hasPlace && inRoom(date)),
    placesLeft: placesLeft(mine),
    mine: mine.mine && { state: mine.mine.state, mark: mine.mine.mark },
  };
};

export const toMySessions = ({
  dates,
  done,
}: Extract<MySessionsResult, { status: 'found' }>): MySessions => ({
  dates: dates.map(toMyDate),
  canChoose: !done,
});
