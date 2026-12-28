'use client';

import { PaletteIcon, Spinner, UploadIcon } from '@open-lms/maker-ui';
import { useEffect, useId, useRef, type JSX } from 'react';
import { ChooseButton } from '../../brand/_screen/PictureButtons';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import type { Photo } from './defaults';
import { framed } from './picture';
import type { Making } from './useMaking';
import type { Reading } from './useReading';

interface ChoiceProps {
  /** Shared by the choices, which makes them one group for the keyboard. */
  group: string;
  src: string;
  label: string;
  isChosen: boolean;
  disabled?: boolean;
  onChoose: () => void;
}

function Choice({ group, src, label, isChosen, disabled, onChoose }: ChoiceProps): JSX.Element {
  return (
    <S.Choice>
      <input
        type="radio"
        name={group}
        aria-label={label}
        checked={isChosen}
        disabled={disabled}
        onChange={onChoose}
      />
      <img {...framed(src)} alt="" />
    </S.Choice>
  );
}

interface PhotosProps {
  photos: readonly Photo[];
  /** The name of the chosen one. Undefined: the person's own picture. */
  chosen: string | undefined;
  /** The address of the person's own picture, when there is one. */
  own: string | null;
  disabled?: boolean;
  /** Empty is the person's own picture. */
  onPhoto: (name: string) => void;
}

function Photos({ photos, chosen, own, disabled, onPhoto }: PhotosProps): JSX.Element {
  const shared = { group: useId(), disabled };
  return (
    <S.Photos role="radiogroup" aria-label={C.pictures}>
      {photos.map(({ name, src, shows }, index) => (
        <Choice
          key={name}
          {...shared}
          src={src}
          label={index === 0 ? C.default(shows) : shows}
          isChosen={name === chosen}
          onChoose={() => onPhoto(name)}
        />
      ))}
      {own === null ? null : (
        <Choice
          {...shared}
          src={own}
          label={C.own}
          isChosen={chosen === undefined}
          onChoose={() => onPhoto('')}
        />
      )}
    </S.Photos>
  );
}

function MakeTile({ making, disabled }: { making: Making; disabled?: boolean }): JSX.Element {
  const { isMaking, start } = making;
  return (
    <S.Tile
      type="button"
      aria-label={C.make}
      aria-busy={isMaking}
      disabled={disabled}
      // Not `disabled`, which would drop the keyboard focus from the button just used.
      aria-disabled={isMaking || undefined}
      onClick={isMaking ? undefined : start}
    >
      {isMaking ? <Spinner size="md" /> : <PaletteIcon size={20} />}
      {isMaking ? C.making : C.make}
    </S.Tile>
  );
}

export interface CoverPanelProps extends PhotosProps {
  id: string;
  /** A file on its way to being the picture. A large one takes a while, which the tile shows. */
  reading: Pick<Reading, 'isReading' | 'read'>;
  /** Has a picture made for the course. Null where that is not offered. */
  making: Making | null;
}

/** The pictures a course can be given, and the ways to get another. It opens at the chosen one. */
export function CoverPanel({ id, reading, making, ...photos }: CoverPanelProps): JSX.Element {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <S.Panel ref={panel} id={id} data-panel>
      <S.Grid>
        <Photos {...photos} />
        {making ? <MakeTile making={making} disabled={photos.disabled} /> : null}
        <ChooseButton
          label={C.uploadLabel}
          onFile={reading.read}
          render={(choose) => (
            <S.Tile
              type="button"
              aria-label={C.uploadLabel}
              aria-busy={reading.isReading}
              disabled={photos.disabled}
              onClick={choose}
            >
              {reading.isReading ? <Spinner size="md" /> : <UploadIcon size={20} />}
              {C.upload}
            </S.Tile>
          )}
        />
      </S.Grid>
      {making ? <S.Note>{making.isMaking ? C.makingNote : C.makeNote}</S.Note> : null}
    </S.Panel>
  );
}
