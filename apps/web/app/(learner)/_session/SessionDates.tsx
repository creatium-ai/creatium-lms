'use client';

import type { MySessionDate } from '@open-lms/contracts';
import { Button, ConfirmDialog } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { RoomDoor } from '../../_ui/RoomDoor';
import { SessionTime } from '../../_ui/SessionTime';
import { joinRoom } from '../_client/sessions';
import { calendarFile } from './calendar-file';
import { leaderText, roomText, SESSION_COPY as C, stateText } from './copy';
import * as S from './styles';
import type { Sessions } from './use-sessions';

interface AboutProps {
  date: MySessionDate;
  /** What is said first, in place of how many places are left. */
  state?: string;
  /** Where its file for a calendar is, for someone with a place. */
  calendar?: string;
  /** The attempt of someone with a place, which lets them into the meeting room. */
  attemptId?: string;
}

/** When, where and with whom. Only someone with a place gets the link. */
function About({ date, state, calendar, attemptId }: AboutProps): JSX.Element {
  const { place, online, link, leader } = date;
  const where = [place, online ? C.online : null].filter(Boolean).join(', ');
  const room = state === undefined ? roomText(date.placesLeft) : null;
  return (
    <S.About>
      {state ? <p>{state}</p> : null}
      <p>
        <SessionTime startsAt={date.startsAt} endsAt={date.endsAt} />
      </p>
      <p>{where}</p>
      {leader ? <p>{leaderText(leader)}</p> : null}
      {link ? (
        <p>
          <a href={link} target="_blank" rel="noopener noreferrer">
            {C.join}
          </a>
        </p>
      ) : null}
      {date.meetingRoom && attemptId ? (
        <RoomDoor date={date} ask={() => joinRoom(attemptId, date.id)} />
      ) : null}
      {calendar ? (
        <p>
          <a href={calendar} download>
            {C.calendar}
          </a>
        </p>
      ) : null}
      {room ? <S.Quiet>{room}</S.Quiet> : null}
    </S.About>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }): JSX.Element => {
  const id = useId();
  return (
    <S.Group aria-labelledby={id}>
      <S.Heading id={id}>{title}</S.Heading>
      <S.Dates>{children}</S.Dates>
    </S.Group>
  );
};

interface DateProps {
  date: MySessionDate;
  sessions: Sessions;
  /** The learner has a place on a date to come, which waiting for another one does not give up. */
  hasPlace: boolean;
}

interface AskToLeaveProps {
  open: boolean;
  /** On the waitlist, without a place. */
  waits: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const AskToLeave = ({ waits, ...dialog }: AskToLeaveProps): JSX.Element => (
  <ConfirmDialog
    {...dialog}
    title={waits ? C.leaveTitle : C.cancelTitle}
    message={waits ? C.leaveText : C.cancelText}
    confirmLabel={waits ? C.leave : C.cancel}
    cancelLabel={C.keep}
  />
);

const hasBegun = ({ startsAt }: MySessionDate): boolean => Date.parse(startsAt) <= Date.now();

const canLeave = (date: MySessionDate): boolean =>
  date.mine?.mark === null && !date.canceled && !hasBegun(date);

/** What another choice does to this wait. */
const WaitNote = ({ hasPlace }: Pick<DateProps, 'hasPlace'>): JSX.Element => (
  <S.Quiet>{hasPlace ? C.keeps : C.ends}</S.Quiet>
);

/** A date of the learner, and giving it up, which is asked once more. */
function Mine({ date, sessions, hasPlace }: DateProps): JSX.Element {
  const [asking, setAsking] = useState(false);
  const { saving, choose } = sessions;
  const waits = date.mine?.state === 'waiting';
  const isOpen = canLeave(date);
  const isThis = saving?.leaves === date.id;
  const leave = () => {
    setAsking(false);
    void choose({ dateId: null, leaves: date.id });
  };
  return (
    <S.OneDate>
      <About
        date={date}
        state={stateText(date)}
        attemptId={sessions.attemptId}
        calendar={isOpen && !waits ? calendarFile(sessions.attemptId, date.id) : undefined}
      />
      {isOpen && waits ? <WaitNote hasPlace={hasPlace} /> : null}
      {isOpen ? (
        <Button
          variant="secondary"
          loading={isThis}
          disabled={saving !== null && !isThis}
          busyLabel={C.saving}
          onClick={() => setAsking(true)}
        >
          {waits ? C.leave : C.cancel}
        </Button>
      ) : null}
      <AskToLeave open={asking} waits={waits} onClose={() => setAsking(false)} onConfirm={leave} />
    </S.OneDate>
  );
}

/** A date to choose. A full one offers its waitlist. */
function Open({ date, sessions, hasPlace }: DateProps): JSX.Element {
  const { saving, choose, now } = sessions;
  const isFull = date.placesLeft === 0;
  const label = hasPlace ? C.change : C.signUp;
  const isThis = saving?.dateId === date.id;
  return (
    <S.OneDate>
      <About date={date} />
      {now?.canChoose ? (
        <>
          {isFull && hasPlace ? <S.Quiet>{C.keeps}</S.Quiet> : null}
          <Button
            variant="secondary"
            loading={isThis}
            disabled={saving !== null && !isThis}
            busyLabel={C.saving}
            onClick={() => void choose({ dateId: date.id, waitlist: isFull })}
          >
            {isFull ? C.wait : label}
          </Button>
        </>
      ) : null}
    </S.OneDate>
  );
}

/** The learner's own dates first, and then the ones they can choose. */
export function SessionDates({
  sessions,
  dates,
}: {
  sessions: Sessions;
  dates: readonly MySessionDate[];
}): JSX.Element {
  const mine = dates.filter((date) => date.mine !== null);
  const others = dates.filter((date) => date.mine === null);
  const hasPlace = mine.some((date) => date.mine?.state === 'going' && canLeave(date));
  if (dates.length === 0) {
    return <S.Quiet>{C.none}</S.Quiet>;
  }
  return (
    <>
      {mine.length > 0 ? (
        <Group title={mine.length > 1 ? C.yourDates : C.yours}>
          {mine.map((date) => (
            <Mine key={date.id} date={date} sessions={sessions} hasPlace={hasPlace} />
          ))}
        </Group>
      ) : null}
      {others.length > 0 ? (
        <Group title={mine.length > 0 ? C.others : C.dates}>
          {others.map((date) => (
            <Open key={date.id} date={date} sessions={sessions} hasPlace={hasPlace} />
          ))}
        </Group>
      ) : null}
    </>
  );
}
