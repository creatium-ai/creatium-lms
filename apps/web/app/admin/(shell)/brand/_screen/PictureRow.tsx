'use client';

import { Button } from '@open-lms/maker-ui';
import { useRef, type JSX } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import { COPY, resetNameOf } from './copy';
import { NotLiveYet } from './LiveState';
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
  /** Where it is seen. */
  place?: string;
  /** Large, with its name below it. On a phone it is a row all the same. */
  tile?: boolean;
}

type ThumbProps = Pick<PictureRowProps, 'kind' | 'original'> & { own: string | null };

function Thumb({ kind, own, original }: ThumbProps): JSX.Element {
  const source = own ?? original;
  const isOnLight = useIsOnLight(kind === 'logo' ? own : null);
  return (
    <S.Thumb
      data-kind={kind}
      data-on-light={isOnLight || undefined}
      data-empty={source === null || undefined}
    >
      {source === null ? null : <img src={source} alt="" />}
    </S.Thumb>
  );
}

/** One picture: how it looks now, its name and a way to change it. */
export function PictureRow(props: PictureRowProps): JSX.Element {
  const { brand, kind, name, original, isLive = true, place, tile } = props;
  const own = brand.pictures[kind];
  const take = (file: File) => brand.pick(kind, file);
  const drop = useDrop(take);
  const buttons = useRef<HTMLDivElement>(null);
  const reset = () => {
    brand.remove(kind);
    // This button goes away with the picture, and the focus must not go with it.
    buttons.current?.querySelector('button')?.focus();
  };
  return (
    <S.PictureRow {...drop} data-tile={tile || undefined}>
      <Thumb kind={kind} own={own} original={original} />
      <S.PictureName>
        <span>{name}</span>
        <NotLiveYet unless={isLive} />
        {place ? <S.Place>{place}</S.Place> : null}
      </S.PictureName>
      <S.Buttons ref={buttons}>
        <ChooseButton label={COPY.change} of={name} onFile={take} />
        {own === null ? null : (
          <Button
            variant={tile ? 'secondary' : 'tertiary'}
            size="sm"
            aria-label={resetNameOf(kind)}
            onClick={reset}
          >
            {COPY.reset}
          </Button>
        )}
      </S.Buttons>
    </S.PictureRow>
  );
}
