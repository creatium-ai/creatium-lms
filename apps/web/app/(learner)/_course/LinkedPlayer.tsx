'use client';

import type { JSX } from 'react';
import { EmbedPlayer } from './EmbedPlayer';
import { LinkPlayer } from './LinkPlayer';
import type { PlayerProps } from './players';

/** Something on another site: inside this page, or in a new tab, as its author chose. */
export function LinkedPlayer(props: PlayerProps): JSX.Element {
  return props.live.course.course.openIn === 'frame' ? (
    <EmbedPlayer live={props.live} />
  ) : (
    <LinkPlayer {...props} />
  );
}
