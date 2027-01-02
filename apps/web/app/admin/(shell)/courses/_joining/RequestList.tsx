'use client';

import type { AnswerRequestsBody, CourseRequest, RequestsAnswered } from '@open-lms/contracts';
import { Button, Checkbox, SectionCard } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { REQUESTS_COPY as C, moreText, type ListKind } from './copy';
import { Decline } from './Decline';
import { Person } from './Person';
import * as S from './requests-styles';

const REQUESTS: ListKind = 'requests';

export type SendAnswer = (answer: AnswerRequestsBody) => Promise<RequestsAnswered | null>;

interface ListProps {
  kind: ListKind;
  total: number;
  people: readonly CourseRequest[];
  /** All places are taken. */
  full: boolean;
  send: SendAnswer;
}

/** Who is ticked. Only people who are still in the list count. */
function useTicked(people: readonly CourseRequest[]) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const chosen = people.filter(({ id }) => ticked.has(id));
  const tick = (ids: readonly string[], on: boolean) => {
    const next = new Set(chosen.map(({ id }) => id));
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setTicked(next);
  };
  return { chosen, tick, isTicked: (id: string) => ticked.has(id) };
}

function useAnswer({ kind, people, send }: ListProps) {
  const ticked = useTicked(people);
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  // Who it is about from when it was asked, also when the list is read again meanwhile.
  const [declining, setDeclining] = useState<readonly string[]>([]);
  // With only one person there is nobody to choose between.
  const shown = people.length === 1 ? people : ticked.chosen;
  const about = shown.map(({ id }) => id);
  const answer = async (approve: boolean, reason?: string) => {
    setBusy(approve ? 'approve' : 'decline');
    const ids = approve ? about : [...declining];
    await send({ ids, from: kind, approve, ...(reason ? { reason } : {}) });
    setBusy(null);
    setDeclining([]);
  };
  return { ...ticked, about, busy, declining, setDeclining, answer };
}

function All({ people, chosen, tick }: Pick<ListProps, 'people'> & ReturnType<typeof useTicked>) {
  const isAll = chosen.length === people.length;
  const everyone = people.map(({ id }) => id);
  return (
    <Checkbox
      label={C.all}
      checked={isAll}
      indeterminate={chosen.length > 0 && !isAll}
      onChange={(on) => tick(everyone, on)}
    />
  );
}

type Answering = ReturnType<typeof useAnswer>;

function Ways({ kind, state }: { kind: ListKind; state: Answering }): JSX.Element {
  const { about, busy, setDeclining, answer } = state;
  const isOff = about.length === 0 || busy !== null;
  return (
    <S.Ways>
      <Button
        size="sm"
        disabled={isOff}
        loading={busy === 'approve'}
        onClick={() => void answer(true)}
      >
        {kind === REQUESTS ? C.approve : C.enroll}
      </Button>
      <Button size="sm" variant="secondary" disabled={isOff} onClick={() => setDeclining(about)}>
        {kind === REQUESTS ? C.decline : C.remove}
      </Button>
    </S.Ways>
  );
}

/** People who ask or wait, the longest waiting first, with an answer for one or several of them. */
export function RequestList(props: ListProps): JSX.Element {
  const { kind, total, people, full } = props;
  const state = useAnswer(props);
  const { tick, isTicked, busy, declining, setDeclining, answer } = state;
  const isOne = people.length === 1;
  return (
    <SectionCard title={`${C[kind]} (${total})`}>
      {kind === REQUESTS && full ? <S.Small>{C.full}</S.Small> : null}
      {isOne ? null : <All people={people} {...state} />}
      <S.Rows aria-label={C[kind]}>
        {people.map((person) => (
          <Person
            key={person.id}
            person={person}
            ticked={isTicked(person.id)}
            onTick={isOne ? undefined : (on) => tick([person.id], on)}
          />
        ))}
      </S.Rows>
      {total > people.length ? <S.Small>{moreText(people.length, total)}</S.Small> : null}
      <Ways kind={kind} state={state} />
      {declining.length > 0 ? (
        <Decline
          kind={kind}
          count={declining.length}
          busy={busy === 'decline'}
          onClose={() => setDeclining([])}
          onDecline={(reason) => void answer(false, reason)}
        />
      ) : null}
    </SectionCard>
  );
}
