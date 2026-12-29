'use client';

import type { PersonLearning } from '@open-lms/contracts';
import { Meter } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { NO_COURSES } from '../../people/_copy/people';
import { ActiveDay } from '../../people/_list/ActiveDay';
import { LEARNING_COPY } from '../_copy/people';
import * as S from './learning-styles';

/** The day they last learned; for who has courses and never did, that they have not started. */
function LastActive({ given, lastActiveAt }: PersonLearning): JSX.Element | null {
  if (lastActiveAt === null && given === 0) {
    return null;
  }
  return (
    <>
      {' '}
      <S.Day>
        <S.Words>{lastActiveAt === null ? '· ' : LEARNING_COPY.lastLearned}</S.Words>
        <span>
          {lastActiveAt === null ? (
            LEARNING_COPY.notStarted
          ) : (
            <ActiveDay at={lastActiveAt} inSentence />
          )}
        </span>
      </S.Day>
    </>
  );
}

/**
 * How one member is doing: their courses, those done and when they last learned. In columns where
 * there is room, and as one line over a bar on a phone. The words are the same in both.
 */
export function MemberLearning({ learning }: { learning: PersonLearning }): JSX.Element {
  const { given, done } = learning;
  return (
    <S.Learning>
      {given === 0 ? (
        <S.NoCourses>{NO_COURSES}</S.NoCourses>
      ) : (
        <>
          <Meter value={done / given} />
          <span>
            {`${done} of ${given}`}
            <S.Words>{LEARNING_COPY.done}</S.Words>
          </span>
        </>
      )}
      <LastActive {...learning} />
    </S.Learning>
  );
}
