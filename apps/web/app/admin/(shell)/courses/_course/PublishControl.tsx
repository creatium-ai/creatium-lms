'use client';

import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { PUBLISH_COPY as C } from '../_copy/courses';
import { CONFLICTS, failureText, LOOK_AGAIN } from '../_copy/reasons';
import { useKeptInCourse } from '../_sessions/useSignedUp';
import { canPublish, publishPath, type CourseState } from './model';
import { useAnswerInView } from './use-answer-in-view';
import type { Publishing } from './usePublish';

export interface PublishControlProps {
  id: string;
  state: CourseState;
}

export function PublishControl({ id, state }: PublishControlProps): JSX.Element | null {
  const router = useRouter();
  return canPublish(state) ? (
    <Button onClick={() => router.push(publishPath(id))}>{C.toPublish}</Button>
  ) : null;
}

interface UnpublishQuestionProps {
  publishing: Publishing;
  open: boolean;
  close: () => void;
  /** Of a course with a classroom session, where people may be signed up. */
  sessionsOf?: string;
}

export function UnpublishQuestion(props: UnpublishQuestionProps): JSX.Element {
  const { publishing, open, close, sessionsOf } = props;
  const kept = useKeptInCourse(open ? sessionsOf : undefined);
  const unpublish = async () => {
    await publishing.change(false);
    close();
  };
  return (
    <ConfirmDialog
      open={open}
      onClose={close}
      onConfirm={() => void unpublish()}
      title={C.unpublishTitle}
      message={kept ? `${C.unpublishBody} ${kept}` : C.unpublishBody}
      confirmLabel={C.unpublish}
      loading={publishing.busy}
    />
  );
}

function textOf(outcome: Publishing['outcome']): { done?: string; refused?: string } {
  if (outcome === null) {
    return {};
  }
  const { result } = outcome;
  if (result.kind === 'modules_changed') {
    return { refused: LOOK_AGAIN };
  }
  return result.kind === 'done'
    ? { done: C.unpublished }
    : { refused: failureText(result, CONFLICTS.publish) };
}

type PublishMessageProps = Pick<Publishing, 'outcome'> & Pick<PublishControlProps, 'state'>;

/** What came of the last change, unless it led to the published page. Always in the page, so it is read out. */
export function PublishMessage({ outcome, state }: PublishMessageProps): JSX.Element {
  const { done, refused } = textOf(outcome);
  const place = useAnswerInView(outcome, state);
  return (
    <>
      <div role="status" ref={done ? place : undefined}>
        {done ? <Notice tone="info">{done}</Notice> : null}
      </div>
      <div role="alert" ref={refused ? place : undefined}>
        {refused ? <Notice tone="warning">{refused}</Notice> : null}
      </div>
    </>
  );
}
