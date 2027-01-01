'use client';

import type {
  AssignmentContent,
  LaunchResponse,
  MyPeerReviews,
  PeerReviewContent,
} from '@open-lms/contracts';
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
import { PeerPart } from './PeerPart';
import * as S from './styles';
import { useHandIns, type HandIns } from './use-hand-ins';
import { usePeerReview } from './use-peer-review';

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

interface ReviewsProps extends Omit<MineProps, 'task'> {
  peer: MyPeerReviews;
  peerReview: PeerReviewContent;
  work: HandIns;
}

/** The reviews that the learner gives to others. */
function Reviews({ peer, peerReview: { questions }, ...about }: ReviewsProps): JSX.Element {
  const review = usePeerReview({ ...about, questions, reviewId: peer.toReview?.id });
  return <PeerPart peer={peer} questions={questions} review={review} />;
}

interface FoundProps extends MineProps {
  work: HandIns;
  mine: NonNullable<HandIns['mine']>;
}

/** The next version, where one can be handed in. */
const Form = ({ mine, task, work, attemptId }: FoundProps): JSX.Element | null =>
  mine.canHandIn ? (
    <HandInForm
      work={work}
      accepts={task.accepts}
      filesAt={task.files ? attemptId : null}
      isForPeers={mine.peer?.next === 'hand_in'}
    />
  ) : null;

/**
 * What the learner handed in, and the next version where one is asked for: under what the trainer
 * said of the last one, so that is read first.
 */
function Found(props: FoundProps): JSX.Element {
  const { mine, task, ...about } = props;
  const { work, attemptId } = about;
  const { peer } = mine;
  const result = useResultFocus(work.handedIn);
  const asksForChanges = mine.items.at(0)?.review?.decision === 'revise';
  return (
    <>
      <Trouble trouble={work.trouble} />
      <VisuallyHidden role="status">{work.handedIn > 0 ? C.handedIn : null}</VisuallyHidden>
      {asksForChanges ? null : <Form {...props} />}
      {peer && task.peerReview && peer.next !== 'hand_in' ? (
        <Reviews {...about} peer={peer} peerReview={task.peerReview} />
      ) : null}
      <HandedIn versions={mine.items} attemptId={attemptId} newestState={result} peer={peer} />
      {asksForChanges ? <Form {...props} /> : null}
    </>
  );
}

/** The learner's own work, once it is read. */
function Mine(props: MineProps): JSX.Element {
  const { live, attemptId, task, readTask } = props;
  const { accepts, files } = task;
  const work = useHandIns(attemptId, live, { accepts, files, readTask });
  const { mine, read } = work;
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
  return <Found {...props} work={work} mine={mine} />;
}

/**
 * Work to hand in: what to do, the learner's own work, and what the trainer said of it. `data-task`
 * tells a theme that the sheet can have a step to do, which comes before the next lesson.
 */
export function AssignmentPlayer({ live }: PlayerProps): JSX.Element {
  const { opened: task, failed, again } = useArrival(live, taskOf);
  const isFramed = useLessonFrame() !== null;
  const attemptId = live.course.attempt?.attemptId;
  if (task === null || attemptId === undefined) {
    return <NotOpen what="assignment" failed={failed} again={again} />;
  }
  return (
    <Stage>
      <Sheet data-task="" data-framed={isFramed || undefined}>
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        <S.Parts>
          <S.Written>{task.instructions}</S.Written>
          <Mine key={attemptId} live={live} attemptId={attemptId} task={task} readTask={again} />
        </S.Parts>
      </Sheet>
    </Stage>
  );
}
