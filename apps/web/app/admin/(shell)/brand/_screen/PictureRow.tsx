'use client';

import { Button, Lozenge } from '@open-lms/maker-ui';
import { useRef, type JSX } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import { COPY, resetNameOf } from './copy';
import { ChooseButton, useDrop } from './PictureButtons';
import { useIsOnLight } from '../../../../_brand/logo-ground';
import * as S from './styles';
import type { BrandDraft } from './use-brand';

export interface PictureRowProps {
  brand: BrandDraft;
  kind: PictureKind;
  name: string;
  /** What is there while the organisation has none of its own. */
  original: string | null;
  /** False marks a picture that is not published; left out where its card says so. */
  isLive?: boolean;
}

/** One picture: how it looks now, its name and a way to change it. */
export function PictureRow(props: PictureRowProps): JSX.Element {
  const { brand, kind, name, original, isLive = true } = props;
  const own = brand.pictures[kind];
  const source = own ?? original;
  const isOnLight = useIsOnLight(kind === 'logo' ? own : null);
  const take = (file: File) => brand.pick(kind, file);
  const drop = useDrop(take);
  const buttons = useRef<HTMLDivElement>(null);
  const reset = () => {
    brand.remove(kind);
    // This button goes away with the picture, and the focus must not go with it.
    buttons.current?.querySelector('button')?.focus();
  };
  return (
    <S.PictureRow {...drop}>
      <S.Thumb
        data-kind={kind}
        data-on-light={isOnLight || undefined}
        data-empty={source === null || undefined}
      >
        {source === null ? null : <img src={source} alt="" />}
      </S.Thumb>
      <S.PictureName>
        <span>{name}</span>
        {isLive ? null : <Lozenge tone="warning">{COPY.notLive}</Lozenge>}
      </S.PictureName>
      <S.Buttons ref={buttons}>
        <ChooseButton label={COPY.change} of={name} onFile={take} />
        {own === null ? null : (
          <Button variant="tertiary" size="sm" aria-label={resetNameOf(kind)} onClick={reset}>
            {COPY.reset}
          </Button>
        )}
      </S.Buttons>
    </S.PictureRow>
  );
}
