'use client';

import { useState } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { readJoiningAction } from '../_actions/actions';
import type { Learners } from '../_tool/useChangeTool';
import type { Abilities } from './abilities';
import type { Copying } from './useCopyCourse';

interface Started {
  course: Pick<Course, 'id' | 'published'>;
  abilities: Pick<Abilities, 'remove'>;
  learners: Learners;
}

/** What the question is about, as it was when it opened. */
export interface Question {
  open: boolean;
  /** People can enroll themselves in the course, or nobody could tell. */
  canEndJoining: boolean;
  endJoining: boolean;
}

export interface StartingAgain {
  /** Left out for a draft that nobody is known to be in: a copy says all there is. */
  ask?: () => void;
  /** The question is on its way. */
  looking: boolean;
  question: Question;
  setEndJoining: (end: boolean) => void;
  close: () => void;
  confirm: () => void;
}

const CLOSED: Question = { open: false, canEndJoining: false, endJoining: false };

/** Runs a course once more: one question, then a copy for the new people. */
export function useStartAgain(started: Started, { start }: Copying): StartingAgain {
  const { course, abilities, learners } = started;
  const [question, setQuestion] = useState(CLOSED);
  const [looking, setLooking] = useState(false);
  const isOffered = async (): Promise<boolean> => {
    if (!abilities.remove) {
      return false;
    }
    const setting = await readJoiningAction(course.id).catch(() => null);
    if (setting === null || setting === 'refused') {
      return setting === null;
    }
    return setting.enabled || setting.code !== undefined;
  };
  const ask = async () => {
    setLooking(true);
    const canEndJoining = await isOffered();
    setLooking(false);
    setQuestion({ open: true, canEndJoining, endJoining: false });
  };
  const close = () => setQuestion((now) => ({ ...now, open: false }));
  const hadPeople = course.published || (typeof learners === 'number' && learners > 0);
  return {
    ask: hadPeople ? () => void ask() : undefined,
    looking,
    question,
    setEndJoining: (endJoining) => setQuestion((now) => ({ ...now, endJoining })),
    close,
    confirm: () => {
      close();
      void start({ endJoining: question.endJoining });
    },
  };
}
