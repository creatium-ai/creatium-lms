'use client';

import type { HandIn, MyPeerReviews, ReceivedReview } from '@open-lms/contracts';
import type { JSX } from 'react';
import { LocalDate } from '../_courses/LocalDate';
import { ASSIGNMENT_COPY as C, peerState, scoreText, stateText, versionText } from './copy';
import { PEER_COPY, pointsText } from './peer-copy';
import * as S from './styles';

export const Work = ({ work }: Pick<HandIn, 'work'>): JSX.Element => (
  <S.Written>
    {work.format === 'text' ? (
      work.text
    ) : (
      <a href={work.url} target="_blank" rel="noopener noreferrer nofollow">
        {work.url}
      </a>
    )}
  </S.Written>
);

function Answer({ review }: { review: NonNullable<HandIn['review']> }): JSX.Element | null {
  const { comment, score } = review;
  return comment === null && score === null ? null : (
    <S.Comment>
      <p>{C.comment}</p>
      {comment === null ? null : <S.Written>{comment}</S.Written>}
      {score === null ? null : <S.Quiet>{scoreText(score)}</S.Quiet>}
    </S.Comment>
  );
}

/** What another learner said of it. Who, the page is never told. */
const Received = ({ answers }: ReceivedReview): JSX.Element => (
  <S.Comment>
    <p>{PEER_COPY.fromLearners}</p>
    {answers.map((answer) => (
      <div key={answer.question}>
        <S.Quiet>{answer.question}</S.Quiet>
        <S.Written>{'words' in answer ? answer.words : pointsText(answer.points)}</S.Written>
      </div>
    ))}
  </S.Comment>
);

/** One version: what became of it, what the trainer said, and the work itself. */
const Version = ({ version, state }: { version: HandIn; state?: string }): JSX.Element => (
  <S.Version>
    <S.State>
      {state ?? stateText(version)}
      <span>
        {versionText(version.number)}, <LocalDate iso={version.handedInAt} dayFirst />
      </span>
    </S.State>
    {version.earlierRound ? <S.Quiet>{C.earlierRound}</S.Quiet> : null}
    {version.review ? <Answer review={version.review} /> : null}
    {version.reviews?.map((review) => (
      <Received key={review.id} {...review} />
    ))}
    <Work work={version.work} />
  </S.Version>
);

/** The newest version, and the ones before it folded away. */
export function HandedIn({
  versions,
  peer,
}: {
  versions: readonly HandIn[];
  /** Where other learners review it. */
  peer?: MyPeerReviews;
}): JSX.Element | null {
  const [newest, ...earlier] = versions;
  if (!newest) {
    return null;
  }
  return (
    <>
      <Version version={newest} state={peerState(newest, peer)} />
      {earlier.length > 0 ? (
        <S.Earlier>
          <summary>{C.earlier}</summary>
          {earlier.map((version) => (
            <Version key={version.id} version={version} />
          ))}
        </S.Earlier>
      ) : null}
    </>
  );
}
