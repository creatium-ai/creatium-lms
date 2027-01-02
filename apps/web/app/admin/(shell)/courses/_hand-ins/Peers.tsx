import type { HandInForReview, PeerAnswer, PeerReviewForTrainer } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { HAND_IN_COPY as C, learnerName, pointsText } from './copy';
import * as S from './styles';
import type { Reviewing } from './useReview';

const Answer = ({ answer }: { answer: PeerAnswer }): JSX.Element => (
  <div>
    <S.Quiet>{answer.question}</S.Quiet>
    <S.Written>{'words' in answer ? answer.words : pointsText(answer.points)}</S.Written>
  </div>
);

function stateOf({ sentAt, takenAway }: PeerReviewForTrainer): string | null {
  if (takenAway) {
    return C.takenAway;
  }
  return sentAt === null ? C.notSent : null;
}

type PeersProps = Pick<Reviewing['peers'], 'changing' | 'trouble' | 'change'> & {
  peer: NonNullable<HandInForReview['peer']>;
};

function Review({
  review,
  peers: { peer, changing, change },
}: {
  review: PeerReviewForTrainer;
  peers: PeersProps;
}): JSX.Element {
  const { id, reviewer, answers, takenAway } = review;
  const name = reviewer ? learnerName(reviewer) : C.hiddenName;
  const state = stateOf(review);
  return (
    <S.Answer>
      <S.Heading as="h4">
        {name}
        {state ? <span>{state}</span> : null}
      </S.Heading>
      {answers.map((answer, at) => (
        <Answer key={at} answer={answer} />
      ))}
      {peer.canTakeAway && !takenAway ? (
        <div>
          <Button
            size="sm"
            variant="tertiary"
            aria-label={`${C.takeAway}: ${name}`}
            loading={changing === id}
            disabled={changing !== null && changing !== id}
            busyLabel={C.sending}
            onClick={() => void change(id)}
          >
            {C.takeAway}
          </Button>
        </div>
      ) : null}
    </S.Answer>
  );
}

/** What other learners said of the work, with who did. Nobody sees these names on their own work. */
export function Peers(props: PeersProps): JSX.Element {
  const { peer, changing, trouble, change } = props;
  return (
    <S.Version>
      <S.Heading>{C.fromLearners}</S.Heading>
      {peer.reviews.length === 0 ? <S.Quiet>{C.noReviews}</S.Quiet> : null}
      {peer.reviews.map((review) => (
        <Review key={review.id} review={review} peers={props} />
      ))}
      <div role="alert">{trouble ? <Notice tone="warning">{trouble}</Notice> : null}</div>
      {peer.canGive ? (
        <div>
          <Button
            size="sm"
            variant="secondary"
            loading={changing === 'give'}
            disabled={changing !== null && changing !== 'give'}
            busyLabel={C.sending}
            onClick={() => void change()}
          >
            {C.give}
          </Button>
        </div>
      ) : null}
    </S.Version>
  );
}
