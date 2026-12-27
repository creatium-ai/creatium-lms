'use client';

import type { PageEmbed } from '@open-lms/contracts';
import type { JSX } from 'react';
import { tabAddress } from '../_ui/embed-address';
import { FRAME_LIMITS, frameOrigin } from '../_ui/frame-policy';
import * as S from './page-styles';

export interface EmbedHereProps extends Readonly<PageEmbed['attrs']> {
  /** While the page is written it only shows which site it is. */
  isStill?: boolean;
}

/**
 * Another site inside a page. It may fill the screen and nothing else: what records a learner has a
 * lesson of its own, where the author allows it and the learner is told.
 */
export function EmbedHere({ url, title, height, isStill = false }: EmbedHereProps): JSX.Element {
  if (!url.startsWith('https:') || frameOrigin(url, window.location.origin) === null) {
    return <S.NoVideo>This cannot be shown here.</S.NoVideo>;
  }
  return (
    <>
      <S.Site
        src={url}
        title={title}
        allow="fullscreen"
        sandbox={FRAME_LIMITS}
        referrerPolicy="origin"
        loading="lazy"
        tabIndex={isStill ? -1 : undefined}
        data-height={height}
        data-still={isStill || undefined}
      />
      {/* Nothing tells this page when a site refuses to be framed: the way out is always there. */}
      {isStill ? null : (
        <S.Elsewhere>
          <a
            href={tabAddress(url)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open in a new tab, ${title}`}
          >
            Open in a new tab
          </a>
        </S.Elsewhere>
      )}
    </>
  );
}
