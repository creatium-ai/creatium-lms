'use client';

import type { JSX } from 'react';
import * as S from '../../_library/pick/styles';
import { Thumbnail } from '../../_library/pick/Thumbnail';
import { TILE } from './add-copy';
import { LessonIcon } from './ChooseStep';
import type { Tiled } from './choices';

interface LessonPreviewProps {
  kind: Tiled;
  title: string;
  /** What it is, where that says more than its tile. */
  type?: string;
}

/** A link is never opened to make a preview, and neither is a file. */
export function LessonPreview(props: LessonPreviewProps): JSX.Element {
  const { kind, title, type = TILE[kind].name } = props;
  return (
    <div aria-hidden="true">
      <S.PreviewTitle>How it will look</S.PreviewTitle>
      <S.Tile as="div" data-preview>
        <Thumbnail icon={<LessonIcon kind={kind} />} />
        <S.Words>
          <S.Name>{title || type}</S.Name>
          {title ? <S.Quiet>{type}</S.Quiet> : null}
        </S.Words>
      </S.Tile>
    </div>
  );
}
