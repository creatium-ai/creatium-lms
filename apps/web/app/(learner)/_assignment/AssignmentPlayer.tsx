'use client';

import type { AssignmentContent, LaunchResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { useLessonFrame } from '../_course/look';
import { NotOpen } from '../_course/NotOpen';
import { FrameTitle, Sheet } from '../_course/PagePlayer.styles';
import type { PlayerProps } from '../_course/players';
import { useArrival } from '../_course/use-arrival';
import { Stage } from '../_course/Video.styles';
import { ASSIGNMENT_COPY as C, TROUBLE } from './copy';
import { HandedIn } from './HandedIn';
import { HandInForm } from './HandInForm';
import * as S from './styles';
import { useHandIns, type HandIns } from './use-hand-ins';

const taskOf = ({ content }: LaunchResponse): AssignmentContent | undefined =>
  content.kind === 'assignment' ? content : undefined;

/** What came of the last press, where its field does not say it. */
const Trouble = ({ trouble }: Pick<HandIns, 'trouble'>): JSX.Element => (
  <div role="alert">
    {trouble === 'changed' || trouble === 'failed' ? (
      <Notice tone="warning">{TROUBLE[trouble]}</Notice>
    ) : null}
  </div>
);

/** The form goes once the work is handed in, so what became of it takes the focus and is read out. */
function useResultFocus(handedIn: number): RefObject<HTMLHeadingElement | null> {
  const result = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (handedIn > 0) {
      result.current?.focus();
    }
  }, [handedIn]);
  return result;
}

interface MineProps extends Pick<PlayerProps, 'live'> {
  attemptId: string;
  task: AssignmentContent;
  readTask: () => void;
}

/**
 * What the learner handed in, and the next version where one is asked for: under what the trainer
 * said of the last one, so that is read first.
 */
function Mine({ live, attemptId, task, readTask }: MineProps): JSX.Element {
  const { accepts, files } = task;
  const work = useHandIns(attemptId, live, { accepts, files, readTask });
  const { mine, read, trouble, handedIn } = work;
  const result = useResultFocus(handedIn);
  if (mine === undefined) {
    return <S.Quiet role="status">{C.loading}</S.Quiet>;
  }
  if (mine === null) {
    const again = (
      <Button size="sm" variant="secondary" onClick={() => void read()}>
        Try again
      </Button>
    );
    return (
      <Notice tone="warning" action={again}>
        {TROUBLE.unread}
      </Notice>
    );
  }
  const form = mine.canHandIn ? (
    <HandInForm work={work} accepts={accepts} filesAt={files ? attemptId : null} />
  ) : null;
  const asksForChanges = mine.items.at(0)?.review?.decision === 'revise';
  return (
    <>
      <Trouble trouble={trouble} />
      <VisuallyHidden role="status">{handedIn > 0 ? C.handedIn : null}</VisuallyHidden>
      {asksForChanges ? null : form}
      <HandedIn versions={mine.items} attemptId={attemptId} newestState={result} />
      {asksForChanges ? form : null}
    </>
  );
}

/** Work to hand in: what to do, the learner's own work, and what the trainer said of it. */
export function AssignmentPlayer({ live }: PlayerProps): JSX.Element {
  const { opened: task, failed, again } = useArrival(live, taskOf);
  const isFramed = useLessonFrame() !== null;
  const attemptId = live.course.attempt?.attemptId;
  if (task === null || attemptId === undefined) {
    return <NotOpen what="assignment" failed={failed} again={again} />;
  }
  return (
    <Stage>
      <Sheet data-framed={isFramed || undefined}>
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        <S.Parts>
          <S.Written>{task.instructions}</S.Written>
          <Mine key={attemptId} live={live} attemptId={attemptId} task={task} readTask={again} />
        </S.Parts>
      </Sheet>
    </Stage>
  );
}
