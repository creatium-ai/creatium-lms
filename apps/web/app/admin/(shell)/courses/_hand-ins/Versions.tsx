'use client';

import type { HandIn, HandInFileParams } from '@open-lms/contracts';
import type { JSX } from 'react';
import { pageLms } from '../../../../_lms/page-lms';
import { forLms } from '../../../../_lms/page-param';
import { HandInFiles } from '../../../../_ui/HandInFiles';
import { exactDate } from '../../people/_invite/invited-when';
import { HAND_IN_COPY as C, scoreText, STATE, versionText } from './copy';
import * as S from './styles';

/** A link sends no header of ours, so the address names the LMS. */
const fileAddress = ({ courseId, handInId, fileId }: HandInFileParams): string =>
  forLms(`/admin-api/courses/${courseId}/hand-ins/${handInId}/files/${fileId}`, pageLms());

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
export const Versions = ({
  courseId,
  versions,
}: {
  courseId: string;
  versions: readonly HandIn[];
}): JSX.Element => (
  <>
    {versions.map(({ id, number, work, files, handedInAt, review }) => (
      <S.Version key={id}>
        <S.Heading>
          {versionText(number)}
          <span>{exactDate(handedInAt)}</span>
        </S.Heading>
        <Work work={work} />
        <HandInFiles
          label={C.files}
          files={files}
          hrefOf={(file) => fileAddress({ courseId, handInId: id, fileId: file.id })}
        />
        {review ? <Review review={review} /> : null}
      </S.Version>
    ))}
  </>
);
