'use client';

import type { WaitingToJoin, WaitingToJoinList } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { When } from '../../audit-log/_screen/When';
import { answerJoinAction } from '../_actions/actions';
import { approvedText, WAITING as C } from '../_copy/joining';
import * as S from './styles';
import { problemOf, type Changes } from './useChanges';

export interface WaitingListProps {
  waiting: WaitingToJoinList;
  changes: Changes;
}

interface WaitingProps {
  one: WaitingToJoin;
  onAnswer: (yes: boolean) => void;
}

const Waiting = ({ one: { email, askedAt }, onAnswer }: WaitingProps): JSX.Element => (
  <S.Row>
    <S.TokenText>
      <S.Name>{email}</S.Name>
      <S.Facts>
        <span>
          {C.asked} <When at={askedAt} />
        </span>
      </S.Facts>
    </S.TokenText>
    <S.RowActions>
      <Button
        variant="secondary"
        size="sm"
        aria-label={C.approve(email)}
        onClick={() => onAnswer(true)}
      >
        {C.yes}
      </Button>
      <Button
        variant="tertiary"
        size="sm"
        aria-label={C.decline(email)}
        onClick={() => onAnswer(false)}
      >
        {C.no}
      </Button>
    </S.RowActions>
  </S.Row>
);

/** The people who proved a work address, the longest wait first. */
export function WaitingList({ waiting, changes }: WaitingListProps): JSX.Element | null {
  const { items, total } = waiting;
  const answer = async ({ id }: WaitingToJoin, yes: boolean): Promise<void> => {
    const result = await changes.run(() => answerJoinAction(id, yes));
    if (result?.kind === 'refused') {
      changes.say(problemOf(result));
    } else if (result) {
      const text = result.kind === 'approved' ? approvedText(result.mail) : C.declined;
      changes.say({ tone: 'done', text });
    }
  };
  if (items.length === 0) {
    return null;
  }
  return (
    <>
      <S.Subhead>{C.title}</S.Subhead>
      <S.WideRows aria-label={C.title} aria-busy={changes.pending || undefined}>
        {items.map((one) => (
          <Waiting key={one.id} one={one} onAnswer={(yes) => void answer(one, yes)} />
        ))}
      </S.WideRows>
      {total > items.length ? <S.Facts>{C.more(total - items.length)}</S.Facts> : null}
    </>
  );
}
