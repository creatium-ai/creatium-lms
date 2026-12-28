'use client';

import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { PUBLISH_COPY as C } from '../_copy/courses';
import { CONFLICTS, failureText, LOOK_AGAIN } from '../_copy/reasons';
import { canPublish, publishPath, type CourseState } from './model';
import { useAnswerInView } from './use-answer-in-view';
import type { Publishing } from './usePublish';

export interface PublishControlProps {
  id: string;
  state: CourseState;
  publishing: Publishing;
}

/**
 * Unpublishes a live course after asking, and leads a draft that is ready to its last step, where it
 * is published. Nothing for a course that has nothing to open yet.
 */
export function PublishControl({ id, state, publishing }: PublishControlProps): JSX.Element | null {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  if (canPublish(state)) {
    return <Button onClick={() => router.push(publishPath(id))}>{C.toPublish}</Button>;
  }
  if (state !== 'published') {
    return null;
  }
  const unpublish = async () => {
    await publishing.change(false);
    setAsking(false);
  };
  return (
    <>
      <Button variant="secondary" onClick={() => setAsking(true)}>
        {C.unpublish}
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => void unpublish()}
        title={C.unpublishTitle}
        message={C.unpublishBody}
        confirmLabel={C.unpublish}
        loading={publishing.busy}
      />
    </>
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
