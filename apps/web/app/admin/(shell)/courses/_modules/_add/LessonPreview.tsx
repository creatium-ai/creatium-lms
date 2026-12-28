'use client';

import type { JSX } from 'react';
import * as S from '../../_library/pick/styles';
import { Thumbnail } from '../../_library/pick/Thumbnail';
import { TILE } from './add-copy';
import { LessonIcon } from './ChooseStep';
import type { LinkedKind } from './choices';

/** A link is never opened to make a preview. */
export function LessonPreview({ kind, title }: { kind: LinkedKind; title: string }): JSX.Element {
  const type = TILE[kind].name;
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
