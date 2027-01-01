'use client';

import { PRIOR_LEARNING_LIMITS, type PriorLearning } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextArea } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { PRIOR, SENT } from '../../../../_prior-learning/copy';
import { Details } from '../../../../_prior-learning/Details';
import { fileOf } from '../../../../_prior-learning/file';
import { Parts, Quiet } from '../../../../_prior-learning/styles';
import { unlessOld } from '../../../../_update/old-page';
import { reviewPriorLearning } from './prior-learning-actions';

const COPY = {
  accept: 'Accept',
  decline: 'Decline',
  reason: 'Reason',
  placeholder: 'Needed to decline. The learner reads it',
  reasonMissing: 'Say why, so the learner knows what to change.',
  effect: 'It completes no course and changes no skill level.',
} as const;
const PROBLEM = {
  changed: 'This has just changed. Look at it once more.',
  no_proof: 'There is no link or file yet, so it cannot be accepted.',
  failed: SENT.failed,
  lost: SENT.lost,
} as const;

interface PriorReviewProps {
  personId: string;
  item: PriorLearning;
  canReview: boolean;
  onChanged: () => void;
  onClose: () => void;
}

type Decision = 'accept' | 'decline';

function useReview({ personId, item, onChanged, onClose }: PriorReviewProps) {
  const [reason, setReason] = useState('');
  const [isMissing, setMissing] = useState(false);
  const [busy, setBusy] = useState<Decision | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const decide = async (decision: Decision): Promise<void> => {
    const said = reason.trim();
    setMissing(decision === 'decline' && !said);
    if (decision === 'decline' && !said) {
      return;
    }
    setBusy(decision);
    const body = { decision, revision: item.revision, ...(said ? { reason: said } : {}) };
    const answer = await unlessOld(reviewPriorLearning(personId, item.id, body), 'lost' as const);
    setBusy(null);
    if (answer === 'saved') {
      onClose();
    } else {
      setProblem(answer === null ? null : PROBLEM[answer]);
    }
    onChanged();
  };
  return { reason, setReason, isMissing, busy, problem, decide };
}

type Review = ReturnType<typeof useReview>;

function Decisions({ busy, decide }: Pick<Review, 'busy' | 'decide'>): JSX.Element {
  return (
    <>
      <Button
        variant="secondary"
        loading={busy === 'decline'}
        disabled={busy !== null}
        onClick={() => void decide('decline')}
      >
        {COPY.decline}
      </Button>
      <Button
        loading={busy === 'accept'}
        disabled={busy !== null}
        onClick={() => void decide('accept')}
      >
        {COPY.accept}
      </Button>
    </>
  );
}

function Reason({ review }: { review: Review }): JSX.Element {
  const { reason, setReason, isMissing, busy, problem } = review;
  return (
    <>
      <TextArea
        label={COPY.reason}
        placeholder={COPY.placeholder}
        value={reason}
        maxLength={PRIOR_LEARNING_LIMITS.reason}
        rows={2}
        disabled={busy !== null}
        error={isMissing ? COPY.reasonMissing : undefined}
        onChange={(event) => setReason(event.target.value)}
      />
      <Quiet>{COPY.effect}</Quiet>
      {problem === null ? null : (
        <Notice tone="warning" role="alert">
          {problem}
        </Notice>
      )}
    </>
  );
}

/** One certificate from elsewhere, with the decision of who reviews the person. */
export function PriorReview(props: PriorReviewProps): JSX.Element {
  const { personId, item, canReview, onClose } = props;
  const review = useReview(props);
  return (
    <Dialog
      open
      size="form"
      title={item.title}
      busy={review.busy !== null}
      onClose={onClose}
      actions={
        canReview ? (
          <Decisions busy={review.busy} decide={review.decide} />
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {PRIOR.close}
          </Button>
        )
      }
    >
      <Parts>
        <Details item={item} file={fileOf(personId, item.id)} />
        {canReview ? <Reason review={review} /> : null}
      </Parts>
    </Dialog>
  );
}
