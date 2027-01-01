'use client';

import type { HandIn } from '@open-lms/contracts';
import type { JSX } from 'react';
import { exactDate } from '../../people/_invite/invited-when';
import { scoreText, STATE, versionText } from './copy';
import * as S from './styles';

/** Plain text, or a link that opens on its own. Nothing a learner sends is shown as a page here. */
const Work = ({ work }: Pick<HandIn, 'work'>): JSX.Element => (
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

function Review({ review }: { review: NonNullable<HandIn['review']> }): JSX.Element {
  const { label } = STATE[review.decision === 'accept' ? 'accepted' : 'revise'];
  return (
    <S.Answer>
      <S.Heading as="h4">
        {label}
        {review.score === null ? null : <span>{scoreText(review.score)}</span>}
      </S.Heading>
      {review.comment === null ? null : <S.Written>{review.comment}</S.Written>}
    </S.Answer>
  );
}

/** Everything handed in for one assignment, the newest first, each with its answer. */
export const Versions = ({ versions }: { versions: readonly HandIn[] }): JSX.Element => (
  <>
    {versions.map(({ id, number, work, handedInAt, review }) => (
      <S.Version key={id}>
        <S.Heading>
          {versionText(number)}
          <span>{exactDate(handedInAt)}</span>
        </S.Heading>
        <Work work={work} />
        {review ? <Review review={review} /> : null}
      </S.Version>
    ))}
  </>
);
