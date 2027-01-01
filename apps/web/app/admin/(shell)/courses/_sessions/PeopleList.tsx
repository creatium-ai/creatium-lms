'use client';

import { Attendance, type SessionPerson } from '@open-lms/contracts';
import { Button, Lozenge, Notice, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import {
  MARKS,
  markLabel,
  PEOPLE_COPY as P,
  personName,
  SESSIONS_COPY as C,
  UNMARKED,
} from './copy';
import * as S from './styles';
import type { PeopleOnDate } from './usePeople';

type Shared = Pick<PeopleOnDate, 'marking' | 'send'>;

/** What is known of their attendance, or the choice where the caller may mark them. */
function Mark({ person, marking, send }: Shared & { person: SessionPerson }): JSX.Element | null {
  const { mark, state, canMark, signUpId } = person;
  if (state === 'waiting') {
    return <Lozenge tone="warning">{P.waiting}</Lozenge>;
  }
  if (!canMark) {
    return mark ? <span>{markLabel(mark)}</span> : null;
  }
  const choose = (value: string) => {
    const chosen = Attendance.safeParse(value);
    void send({ signUpId, mark: chosen.success ? chosen.data : null });
  };
  return (
    <div data-field>
      <Select
        size="sm"
        aria-label={P.attendance(personName(person.learner))}
        options={MARKS}
        value={mark ?? UNMARKED}
        disabled={marking !== null}
        onChange={choose}
      />
    </div>
  );
}

/** With a hint for whoever marks: someone who went into the meeting room may have been there. */
const Name = ({ person }: { person: SessionPerson }): JSX.Element => (
  <span>
    {personName(person.learner)}
    {person.joined ? <S.Hint>{P.joined}</S.Hint> : null}
    {person.past ? <S.Hint>{P.past}</S.Hint> : null}
  </span>
);

const isUnmarked = ({ canMark, mark }: SessionPerson): boolean => canMark && mark === null;

const Unread = ({ again }: { again: () => void }): JSX.Element => {
  const button = (
    <Button size="sm" variant="secondary" onClick={again}>
      {C.retry}
    </Button>
  );
  return (
    <Notice tone="warning" action={button}>
      {P.unread}
    </Notice>
  );
};

const MarkAll = ({ marking, send }: Shared): JSX.Element => (
  <div>
    <Button
      variant="secondary"
      loading={marking === 'all'}
      disabled={marking !== null && marking !== 'all'}
      busyLabel={C.saving}
      onClick={() => void send({ mark: 'present' })}
    >
      {P.all}
    </Button>
  </div>
);

/** Everyone on a date, those with a place first. `count` is of all of them, seen or not. */
export function PeopleList({
  people,
  count,
}: {
  people: PeopleOnDate;
  count: number;
}): JSX.Element {
  const { list, marking, send } = people;
  if (list === undefined) {
    return <S.Quiet role="status">{P.loading}</S.Quiet>;
  }
  if (list === null) {
    return <Unread again={() => void people.again()} />;
  }
  if (list.rows.length === 0) {
    return <S.Quiet>{count > 0 ? P.noneHere : P.none}</S.Quiet>;
  }
  return (
    <>
      {list.rows.some(isUnmarked) ? <MarkAll marking={marking} send={send} /> : null}
      <S.People>
        {list.rows.map((person) => (
          <S.Person key={person.signUpId}>
            <Name person={person} />
            <Mark person={person} marking={marking} send={send} />
          </S.Person>
        ))}
      </S.People>
      {list.next === null ? null : (
        <div>
          <Button variant="secondary" onClick={() => void people.more()}>
            {P.more}
          </Button>
        </div>
      )}
    </>
  );
}
