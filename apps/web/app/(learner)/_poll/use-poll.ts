'use client';

import type { LaunchResponse, MyPoll, PollContent } from '@open-lms/contracts';
import { useState } from 'react';
import { isTransient, type ClientFailure } from '../_client/learner-api';
import { useCalls } from '../_course/calls';
import { useArrival } from '../_course/use-arrival';
import type { LivePlayable } from '../_course/use-course';
import type { Trouble } from './copy';

export interface OpenedPoll {
  content: PollContent;
  poll: MyPoll;
}

const pollIn = ({ content, poll }: LaunchResponse): OpenedPoll | undefined =>
  content.kind === 'poll' && poll ? { content, poll } : undefined;

/** Of what was picked, what the poll still has. One that takes one answer keeps the first. */
export function stillThere({ options, many }: PollContent, picked: readonly string[]): string[] {
  const there = options.map(({ id }) => id).filter((id) => picked.includes(id));
  return many ? there : there.slice(0, 1);
}

interface Sending {
  content: PollContent | null;
  picked: string[];
  again: () => void;
  /** An answer was saved, and this is what the server has now. Null when it has to be read again. */
  onSent: (poll: MyPoll | null) => void;
}

/** Sends what is picked, and says what stood in the way. */
function useSending(live: LivePlayable, { content, picked, again, onSent }: Sending) {
  const { sendPoll } = useCalls();
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const attemptId = live.course.attempt?.attemptId;
  const failed = (failure: ClientFailure) => {
    if (failure.code === 'conflict') {
      setTrouble('changed');
      onSent(null);
      again();
    } else if (isTransient(failure)) {
      setTrouble('failed');
    } else {
      live.fail(failure);
    }
  };
  const send = async (): Promise<void> => {
    if (busy || content === null || attemptId === undefined) {
      return;
    }
    if (picked.length === 0) {
      setTrouble('nothing');
      return;
    }
    setBusy(true);
    setTrouble(null);
    const { withNames } = content;
    const result = await sendPoll(attemptId, { optionIds: picked, withNames });
    setBusy(false);
    if (result.ok) {
      onSent(result.data.poll);
      live.took(result.data.attempt);
    } else {
      failed(result.failure);
    }
  };
  return { busy, trouble, setTrouble, send };
}

/** What was picked: what is there now, or else what was sent before. */
const pickedIn = (content: PollContent | null, ids: readonly string[] = []): string[] =>
  content ? stillThere(content, ids) : [];

/** The poll on screen: what is picked in it, and what became of the answer. */
export function usePoll(live: LivePlayable) {
  const { opened, failed, again } = useArrival(live, pollIn);
  // What the server said to the last answer. Newer than what the lesson opened with.
  const [sent, setSent] = useState<MyPoll | null>(null);
  const [typed, setTyped] = useState<readonly string[] | null>(null);
  const [isChanging, setChanging] = useState(false);

  const content = opened && opened.content;
  const mine = sent ?? (opened && opened.poll);
  const picked = pickedIn(content, typed ?? mine?.optionIds);
  const onSent = (poll: MyPoll | null) => {
    setSent(poll);
    if (poll) {
      setTyped(null);
      setChanging(false);
    }
  };
  const { setTrouble, ...sending } = useSending(live, { content, picked, again, onSent });
  /** Back to picking, or back to what was sent before. */
  const turn = (changing: boolean) => {
    setTyped(null);
    setTrouble(null);
    setChanging(changing);
  };
  const pick = (ids: readonly string[]) => {
    setTrouble(null);
    setTyped(ids);
  };
  return { content, mine, picked, isChanging, ...sending, failed, again, turn, pick };
}

export type Poll = ReturnType<typeof usePoll>;
