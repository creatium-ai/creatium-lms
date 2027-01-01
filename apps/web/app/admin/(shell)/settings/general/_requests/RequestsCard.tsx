'use client';

import type { JSX } from 'react';
import { outcomeOf, useSwitch } from '../../_switch/use-switch';
import { EmailsCard, UnreadableCard } from '../../email/_course-emails/EmailsCard';
import { changeRequestsAction, readRequestsAction } from './actions';
import { NOT_KEPT, NOTE, TITLE, UNKNOWN } from './copy';

const turnRequests = (isOn: boolean) =>
  outcomeOf(isOn, {
    change: (on) => changeRequestsAction({ managersAnswer: on }),
    read: readRequestsAction,
    notKept: NOT_KEPT,
    unknown: UNKNOWN,
  });

function Card({ saved }: { saved: boolean }): JSX.Element {
  const { turn, ...now } = useSwitch(saved, turnRequests);
  return <EmailsCard title={TITLE} note={NOTE} {...now} onTurn={(on) => void turn(on)} />;
}

/** Who answers when people ask for a course. Null when that could not be read. */
export const RequestsCard = ({ saved }: { saved: boolean | null }): JSX.Element =>
  saved === null ? <UnreadableCard title={TITLE} /> : <Card saved={saved} />;
