'use client';

import type { HandIn } from '@open-lms/contracts';
import type { JSX, RefObject } from 'react';
import { LocalDate } from '../_courses/LocalDate';
import { ASSIGNMENT_COPY as C, scoreText, stateText, versionText } from './copy';
import * as S from './styles';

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

interface VersionProps {
  version: HandIn;
  /** Where the focus goes once this is handed in. */
  state?: RefObject<HTMLHeadingElement | null>;
}

/** One version: what became of it, what the trainer said, and the work itself. */
const Version = ({ version, state }: VersionProps): JSX.Element => (
  <S.Version>
    <S.State ref={state} tabIndex={state && -1}>
      {stateText(version)}
      <span>
        {versionText(version.number)}, <LocalDate iso={version.handedInAt} dayFirst />
      </span>
    </S.State>
    {version.earlierRound ? <S.Quiet>{C.earlierRound}</S.Quiet> : null}
    {version.review ? <Answer review={version.review} /> : null}
    <Work work={version.work} />
  </S.Version>
);

interface HandedInProps {
  versions: readonly HandIn[];
  newestState: VersionProps['state'];
}

/** The newest version, and the ones before it folded away. */
export function HandedIn({ versions, newestState }: HandedInProps): JSX.Element | null {
  const [newest, ...earlier] = versions;
  if (!newest) {
    return null;
  }
  return (
    <>
      <Version version={newest} state={newestState} />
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
