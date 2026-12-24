'use client';

import type { PictureBody } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useEffect, useId, useState, type JSX } from 'react';
import { ChooseButton } from '../../brand/_screen/PictureButtons';
import { shrink } from '../../brand/_screen/shrink';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import type { Photo } from './defaults';
import { choicesOf } from './picture';

const PAUSE_MS = 600;

/**
 * The name the default goes with, once typing has stopped, so the picture does not change with
 * every letter. After a photo is chosen it stays, so the choices keep their places.
 */
function useSettled(name: string, isChosen: boolean): string {
  const [settled, setSettled] = useState(name);
  useEffect(() => {
    if (isChosen) {
      return undefined;
    }
    const timer = setTimeout(() => setSettled(name), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [name, isChosen]);
  return settled;
}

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
      <img src={src} alt="" />
    </S.Choice>
  );
}

export interface CoverPickerProps {
  /** The course's name. The first choice, the default, goes with it. */
  title: string;
  /** The chosen photo of ours. Empty: the person's own picture if there is one, else the default. */
  photo: string;
  /** The address of the course's own picture: one just uploaded, or the one it has. */
  own: string | null;
  disabled?: boolean;
  /** The picture stands beside the choices where there is room. */
  wide?: boolean;
  /** Empty goes back to the course's own picture. */
  onPhoto: (name: string) => void;
  onUpload: (picture: PictureBody) => void;
}

/** Opens a file, makes it small enough to send, and says so when it is no picture. */
function useReading(onUpload: CoverPickerProps['onUpload']) {
  const [isUnreadable, setIsUnreadable] = useState(false);
  const read = async (file: File) => {
    const picture = await shrink(file, 'cover');
    setIsUnreadable(picture === null);
    if (picture) {
      onUpload(picture);
    }
  };
  return { isUnreadable, read };
}

interface ChoicesProps extends Pick<CoverPickerProps, 'own' | 'disabled' | 'onPhoto'> {
  photos: readonly Photo[];
  /** The name of the chosen one. Undefined: the person's own picture. */
  chosen: string | undefined;
}

function Choices({ photos, chosen, own, disabled, onPhoto }: ChoicesProps): JSX.Element {
  const shared = { group: useId(), disabled };
  return (
    <S.Choices>
      <S.Title>{C.title}</S.Title>
      <S.Row data-own={own !== null || undefined}>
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
      </S.Row>
    </S.Choices>
  );
}

/** The course's picture, four photos of ours to choose from, and a way to upload another. */
export function CoverPicker(props: CoverPickerProps): JSX.Element {
  const { title, photo, own, disabled, wide, onPhoto, onUpload } = props;
  const photos = choicesOf(useSettled(title, photo !== ''), photo);
  const { isUnreadable, read } = useReading(onUpload);
  const isOwn = photo === '' && own !== null;
  const chosen = photos.find(({ name }) => name === photo) ?? photos[0];
  return (
    <S.Picker data-wide={wide || undefined}>
      <S.Big src={isOwn ? own : chosen?.src} alt="" />
      <S.Choose>
        <Choices
          {...{ photos, own, disabled, onPhoto }}
          chosen={isOwn ? undefined : chosen?.name}
        />
        <ChooseButton
          label={own === null ? C.upload : C.change}
          disabled={disabled}
          onFile={read}
        />
        <div aria-live="assertive">
          {isUnreadable ? <Notice tone="warning">{C.unreadable}</Notice> : null}
        </div>
      </S.Choose>
    </S.Picker>
  );
}
