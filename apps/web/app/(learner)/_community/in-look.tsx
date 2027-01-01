'use client';

import { type ComponentType, type JSX, useContext } from 'react';
import { withLook } from '../_themes/_shared/look';
import { LOOK as PAPER } from '../_themes/paper/look';
import { FrameTheme } from '../_themes/same-theme';
import { LOOK as ROOM } from '../_themes/studio/look';

/** A part of these pages in the look of the frame. Atlas has the frame and the pieces of Paper. */
export function inLook<P extends object>(Part: ComponentType<P>): ComponentType<P> {
  const [Light, Dark] = [withLook(PAPER, Part), withLook(ROOM, Part)];
  return function InFrameLook(props: P): JSX.Element {
    return useContext(FrameTheme) === 'studio' ? <Dark {...props} /> : <Light {...props} />;
  };
}
