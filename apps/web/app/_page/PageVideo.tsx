'use client';

import type { JSX } from 'react';
import { FRAME_LIMITS, FRAME_PLAYS } from '../(learner)/_practice/PracticeStage';
import * as S from './page-styles';
import { videoPlace } from './video-place';

const TITLE = 'Video';

export interface PageVideoProps {
  url: string;
  /** While the page is written it only shows which video it is. */
  isStill?: boolean;
}

/** A video by its address, in the player that fits it. */
export function PageVideo({ url, isStill = false }: PageVideoProps): JSX.Element {
  const place = videoPlace(url, window.location.origin);
  if (place.kind === 'none') {
    return <S.NoVideo>This video cannot be shown here.</S.NoVideo>;
  }
  if (place.kind === 'file') {
    return <S.File src={place.src} controls={!isStill} preload="metadata" playsInline />;
  }
  return (
    <>
      <S.Frame
        src={place.src}
        title={TITLE}
        allow={FRAME_PLAYS}
        sandbox={FRAME_LIMITS}
        referrerPolicy="origin"
        loading="lazy"
        allowFullScreen
        tabIndex={isStill ? -1 : undefined}
        data-wide
        data-still={isStill || undefined}
      />
      {/* For a site that refuses to be framed: nothing tells this page that one did. */}
      {place.isPlayer || isStill ? null : (
        <S.Elsewhere>
          <a href={url} target="_blank" rel="noopener noreferrer">
            Open in a new tab
          </a>
        </S.Elsewhere>
      )}
    </>
  );
}
