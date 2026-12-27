'use client';

import type { JSX } from 'react';
import { buttonOf } from '../../../_brand/button-color';
import { COPY } from './copy';
import * as S from './color-styles';

/** A button and a link as pages will have them. For the eye only: neither can be pressed. */
export function ColorSample({ color }: { color: string }): JSX.Element {
  const { fill, words } = buttonOf(color);
  return (
    <S.Sample role="img" aria-label={COPY.sample}>
      <i style={{ backgroundColor: fill, color: words }}>{COPY.sampleButton}</i>
      <u style={{ color: fill }}>{COPY.sampleLink}</u>
    </S.Sample>
  );
}
