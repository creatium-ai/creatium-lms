'use client';

import type { LaunchResponse, MyPoll, PollContent } from '@open-lms/contracts';
import { useState } from 'react';
import { isTransient } from '../_client/learner-api';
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

/** The poll on screen: what is picked in it, and what became of the answer. */
export function usePoll(live: LivePlayable) {
  const { sendPoll } = useCalls();
  const arrival = useArrival(live, pollIn);
  // What the server said to the last answer. Newer than what the lesson opened with.
  const [sent, setSent] = useState<MyPoll | null>(null);
  const [typed, setTyped] = useState<readonly string[] | null>(null);
  const [isChanging, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  const content = arrival.opened?.content ?? null;
  const mine = sent ?? arrival.opened?.poll ?? null;
  const picked = content ? stillThere(content, typed ?? mine?.optionIds ?? []) : [];
  const attemptId = live.course.attempt?.attemptId;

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
      setSent(result.data.poll);
      setTyped(null);
      setChanging(false);
      live.took(result.data.attempt);
    } else if (result.failure.code === 'conflict') {
      setTrouble('changed');
      setSent(null);
      arrival.again();
    } else if (isTransient(result.failure)) {
      setTrouble('failed');
    } else {
      live.fail(result.failure);
    }
  };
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
  const { failed, again } = arrival;
  return { content, mine, picked, isChanging, busy, trouble, failed, again, send, turn, pick };
}

export type Poll = ReturnType<typeof usePoll>;
