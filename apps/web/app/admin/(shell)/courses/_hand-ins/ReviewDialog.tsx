'use client';

import type { HandInForReview } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice, TextArea, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { useCloseWarning } from '../../../../_ui/useCloseWarning';
import { HAND_IN_COPY as C, learnerName } from './copy';
import { Peers } from './Peers';
import * as S from './styles';
import { useReview, type Reviewing, type ReviewProps } from './useReview';
import { Versions } from './Versions';

const MAX_COMMENT = 5000;

const Fields = ({ draft, errors, change, sending }: Reviewing): JSX.Element => (
  <>
    <TextArea
      label={C.comment}
      placeholder={C.commentExample}
      rows={3}
      maxLength={MAX_COMMENT}
      value={draft.comment}
      error={errors.comment}
      disabled={sending !== null}
      onChange={(event) => change({ comment: event.target.value })}
    />
    <S.Score>
      <TextField
        label={C.score}
        placeholder={C.scoreExample}
        inputMode="numeric"
        maxLength={3}
        autoComplete="off"
        value={draft.score}
        error={errors.score}
        disabled={sending !== null}
        onChange={(event) => change({ score: event.target.value })}
      />
    </S.Score>
  </>
);

const Answers = ({ sending, answer }: Reviewing): JSX.Element => (
  <>
    <Button
      variant="secondary"
      loading={sending === 'revise'}
      disabled={sending === 'accept'}
      busyLabel={C.sending}
      onClick={() => void answer('revise')}
    >
      {C.revise}
    </Button>
    <Button
      loading={sending === 'accept'}
      disabled={sending === 'revise'}
      busyLabel={C.sending}
      onClick={() => void answer('accept')}
    >
      {C.accept}
    </Button>
  </>
);

type WorkProps = Pick<Reviewing, 'peers'> & { courseId: string; work: HandInForReview };

const Work = ({ courseId, work, peers }: WorkProps): JSX.Element => (
  <>
    {work.earlierRound ? <S.Quiet>{C.earlierRoundSaid}</S.Quiet> : null}
    <S.Version>
      <S.Heading>{C.instructions}</S.Heading>
      <S.Written>{work.lesson.instructions}</S.Written>
    </S.Version>
    <Versions courseId={courseId} versions={work.versions} />
    {work.peer ? <Peers peer={work.peer} {...peers} /> : null}
  </>
);

/** Asks before the window takes an answer along that was typed and not sent. */
function useLeaving({ isTyped }: Reviewing, leave: () => void) {
  const [isAsking, setAsking] = useState(false);
  useCloseWarning(isTyped);
  const question = (
    <ConfirmDialog
      open={isAsking}
      tone="danger"
      title={C.leaveTitle}
      message={C.leaveBody}
      confirmLabel={C.leave}
      cancelLabel={C.stay}
      onClose={() => setAsking(false)}
      onConfirm={leave}
    />
  );
  return { close: () => (isTyped ? setAsking(true) : leave()), question };
}

const Body = ({ courseId, ...review }: Reviewing & Pick<ReviewProps, 'courseId'>): JSX.Element => {
  const { work, problem, peers } = review;
  return (
    <S.Parts>
      {work === undefined ? <S.Quiet role="status">{C.loading}</S.Quiet> : null}
      {work === null ? <Notice tone="warning">{C.gone}</Notice> : null}
      {work ? <Work courseId={courseId} work={work} peers={peers} /> : null}
      {work?.canReview ? <Fields {...review} /> : null}
      <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
    </S.Parts>
  );
};

interface ReviewDialogProps extends ReviewProps {
  /** `isOutdated`: what the list says of this work is no longer so. */
  onClose: (isOutdated: boolean) => void;
}

/** One learner's work for one assignment: all its versions, and the answer to the newest. */
export function ReviewDialog(props: ReviewDialogProps): JSX.Element {
  const { row } = props;
  const review = useReview(props);
  const { close, question } = useLeaving(review, () => props.onClose(review.isOutdated));
  const closeButton = (
    <Button variant="secondary" onClick={close}>
      {C.close}
    </Button>
  );
  return (
    <>
      <Dialog
        open
        dividers
        phone="sheet"
        title={learnerName(row.learner)}
        description={row.lesson.title}
        busy={review.sending !== null}
        onClose={close}
        actions={review.work?.canReview ? <Answers {...review} /> : closeButton}
      >
        <Body courseId={props.courseId} {...review} />
      </Dialog>
      {question}
    </>
  );
}
