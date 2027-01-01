'use client';

import {
  MAX_REVIEW_POINTS,
  MAX_REVIEW_WORDS,
  type MyPeerReviews,
  type PeerReviewContent,
} from '@open-lms/contracts';
import { Button, Notice, RadioGroup, TextArea } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { Work } from './HandedIn';
import { nextText, PEER_COPY as C, PEER_TROUBLE, reviewTitle } from './peer-copy';
import * as S from './styles';
import type { PeerReview } from './use-peer-review';

const POINTS = Array.from({ length: MAX_REVIEW_POINTS }, (_, index) => ({
  value: String(index + 1),
  label: String(index + 1),
}));

interface PartProps {
  peer: MyPeerReviews;
  questions: PeerReviewContent['questions'];
  review: PeerReview;
}

interface QuestionProps extends Pick<PartProps, 'review'> {
  question: PeerReviewContent['questions'][number];
  at: number;
}

function Question({ question, at, review }: QuestionProps): JSX.Element {
  const { draft, errors, isBusy, change } = review;
  const shared = {
    label: <S.Prompt>{question.text}</S.Prompt>,
    value: draft[at] ?? '',
    disabled: isBusy,
    error: errors[at],
  };
  return question.answer === 'points' ? (
    <RadioGroup
      {...shared}
      orientation="horizontal"
      hint={C.pointsHint}
      options={POINTS}
      onChange={(points) => change(at, points)}
    />
  ) : (
    <TextArea
      {...shared}
      placeholder={C.words}
      rows={2}
      maxLength={MAX_REVIEW_WORDS}
      onChange={(event) => change(at, event.target.value)}
    />
  );
}

type Given = NonNullable<MyPeerReviews['toReview']>;

/** The work of somebody else, and the questions about it. Whose it is, nobody is told. */
function ReviewForm({ given, peer, questions, review }: PartProps & { given: Given }): JSX.Element {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void review.send(given.id);
  };
  return (
    <S.Form noValidate onSubmit={submit}>
      <S.State>{reviewTitle(peer)}</S.State>
      <Work work={given.work} />
      {questions.map((question, at) => (
        <Question key={question.text} question={question} at={at} review={review} />
      ))}
      <Button type="submit" size="lg" loading={review.isBusy} busyLabel={C.sending}>
        {C.send}
      </Button>
    </S.Form>
  );
}

function Take({ peer, review }: Pick<PartProps, 'peer' | 'review'>): JSX.Element | null {
  const isNext = peer.next === 'take';
  return isNext || peer.canGiveMore ? (
    <div>
      <Button
        size={isNext ? 'lg' : 'sm'}
        variant={isNext ? 'primary' : 'secondary'}
        loading={review.isBusy}
        busyLabel={C.taking}
        onClick={() => void review.take()}
      >
        {isNext ? C.take : C.takeMore}
      </Button>
    </div>
  ) : null;
}

/** What comes next with the reviews: one line, and one work at a time. */
export function PeerPart(props: PartProps): JSX.Element {
  const { peer, review } = props;
  const line = nextText(peer);
  return (
    <>
      <div role="alert">
        {review.trouble ? <Notice tone="warning">{PEER_TROUBLE[review.trouble]}</Notice> : null}
      </div>
      <S.Quiet role="status">{line}</S.Quiet>
      {peer.toReview ? (
        <ReviewForm key={peer.toReview.id} given={peer.toReview} {...props} />
      ) : (
        <Take peer={peer} review={review} />
      )}
    </>
  );
}
