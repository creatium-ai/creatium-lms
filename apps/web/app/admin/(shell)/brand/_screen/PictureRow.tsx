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
import type { Website } from './use-website';
import { PictureOptions } from './PictureOptions';

export interface PictureRowProps {
  site: Website;
  brand: BrandDraft;
  kind: PictureKind;
  name: string;
  /** What is there while the organisation has none of its own. */
  original: string | null;
}

type ThumbProps = Pick<PictureRowProps, 'kind' | 'original'> & { own: string | null };

function Thumb({ kind, own, original }: ThumbProps): JSX.Element {
  const source = own ?? original;
  const isOnLight = useIsOnLight(kind === 'logo' ? own : null);
  return (
    <S.Thumb
      data-kind={kind}
      data-on-light={kind === 'icon' || isOnLight || undefined}
      data-original={(kind === 'logo' && !own) || undefined}
    >
      {source === null ? null : <img src={source} alt="" />}
    </S.Thumb>
  );
}

/** One picture: how it looks now, its name and a way to change it. */
export function PictureRow(props: PictureRowProps): JSX.Element {
  const { brand, kind, name, original, site } = props;
  const choices = kind === 'logo' ? site.found?.logos : site.found?.photos;
  const items = kind === 'icon' ? undefined : choices;
  const own = brand.pictures[kind];
  const options = { address: site.address, logo: kind === 'logo', name };
  const take = (file: File) => brand.pick(kind, file);
  const buttons = useRef<HTMLDivElement>(null);
  const reset = () => {
    brand.remove(kind);
    // This button goes away with the picture, and the focus must not go with it.
    buttons.current?.querySelector('button')?.focus();
  };
  return (
    <S.PictureRow {...useDrop(take)}>
      <Thumb kind={kind} own={own} original={original} />
      <span>{name}</span>
      <S.Buttons ref={buttons}>
        <NotLiveYet unless={!brand.changes.includes(kind)} />
        <ChooseButton
          label={COPY.change}
          of={name}
          onFile={take}
          render={
            items?.length
              ? (choose, reading) => (
                  <PictureOptions {...options} {...{ items, choose, take, reading }} />
                )
              : undefined
          }
        />
        {own === null ? null : (
          <Button variant="tertiary" size="sm" aria-label={resetNameOf(kind)} onClick={reset}>
            {COPY.reset}
          </Button>
        )}
      </S.Buttons>
    </S.PictureRow>
  );
}
