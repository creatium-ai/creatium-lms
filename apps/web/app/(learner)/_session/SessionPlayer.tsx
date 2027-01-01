'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useLessonFrame } from '../_course/look';
import { NotOpen } from '../_course/NotOpen';
import { FrameTitle, Sheet } from '../_course/PagePlayer.styles';
import type { PlayerProps } from '../_course/players';
import { useArrival } from '../_course/use-arrival';
import { Stage } from '../_course/Video.styles';
import { SESSION_COPY as C, TROUBLE } from './copy';
import { SessionDates } from './SessionDates';
import * as S from './styles';
import { useSessions } from './use-sessions';

const isSession = ({ content }: LaunchResponse): true | undefined =>
  content.kind === 'session' || undefined;

function Dates({ live, attemptId }: Pick<PlayerProps, 'live'> & { attemptId: string }) {
  const sessions = useSessions(attemptId, live);
  const { now, read, trouble } = sessions;
  if (now === undefined) {
    return <S.Quiet role="status">{C.loading}</S.Quiet>;
  }
  if (now === null) {
    const again = (
      <Button size="sm" variant="secondary" onClick={() => void read()}>
        {C.again}
      </Button>
    );
    return (
      <Notice tone="warning" action={again}>
        {TROUBLE.unread}
      </Notice>
    );
  }
  return (
    <>
      <div role="alert">{trouble ? <Notice tone="warning">{TROUBLE[trouble]}</Notice> : null}</div>
      <SessionDates sessions={sessions} dates={now.dates} />
    </>
  );
}

/** A classroom session: its dates, and a place on one of them. */
export function SessionPlayer({ live }: PlayerProps): JSX.Element {
  const { opened, failed, again } = useArrival(live, isSession);
  const isFramed = useLessonFrame() !== null;
  const attemptId = live.course.attempt?.attemptId;
  if (opened === null || attemptId === undefined) {
    return <NotOpen what="session" failed={failed} again={again} />;
  }
  return (
    <Stage>
      <Sheet data-framed={isFramed || undefined}>
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        <S.Parts>
          <Dates live={live} attemptId={attemptId} />
        </S.Parts>
      </Sheet>
    </Stage>
  );
}
