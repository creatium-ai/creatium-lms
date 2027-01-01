'use client';

import type { HandInForReview } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextArea, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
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

type WorkProps = Pick<Reviewing, 'peers'> & { work: HandInForReview };

const Work = ({ work, peers }: WorkProps): JSX.Element => (
  <>
    {work.earlierRound ? <S.Quiet>{C.earlierRoundSaid}</S.Quiet> : null}
    <S.Version>
      <S.Heading>{C.instructions}</S.Heading>
      <S.Written>{work.lesson.instructions}</S.Written>
    </S.Version>
    <Versions versions={work.versions} />
    {work.peer ? <Peers peer={work.peer} {...peers} /> : null}
  </>
);

interface ReviewDialogProps extends ReviewProps {
  /** `isOutdated`: what the list says of this work is no longer so. */
  onClose: (isOutdated: boolean) => void;
}

/** One learner's work for one assignment: all its versions, and the answer to the newest. */
export function ReviewDialog(props: ReviewDialogProps): JSX.Element {
  const { row } = props;
  const review = useReview(props);
  const { work, problem, sending, isOutdated } = review;
  const onClose = () => props.onClose(isOutdated);
  const canReview = work?.canReview ?? false;
  return (
    <Dialog
      open
      dividers
      phone="sheet"
      title={learnerName(row.learner)}
      description={row.lesson.title}
      busy={sending !== null}
      onClose={onClose}
      actions={
        canReview ? (
          <Answers {...review} />
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {C.close}
          </Button>
        )
      }
    >
      <S.Parts>
        {work === undefined ? <S.Quiet role="status">{C.loading}</S.Quiet> : null}
        {work === null ? <Notice tone="warning">{C.gone}</Notice> : null}
        {work ? <Work work={work} peers={review.peers} /> : null}
        {canReview ? <Fields {...review} /> : null}
        <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
      </S.Parts>
    </Dialog>
  );
}
