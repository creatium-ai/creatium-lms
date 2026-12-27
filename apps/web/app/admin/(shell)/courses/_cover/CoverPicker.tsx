'use client';

import { PencilIcon } from '@open-lms/maker-ui';
import { useEffect, useId, useState, type JSX } from 'react';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import { CoverAnswer } from './CoverAnswer';
import { CoverPanel } from './CoverPanel';
import { choicesOf, framed, PHOTOS } from './picture';
import { useCoverPanel } from './useCoverPanel';
import type { Making } from './useMaking';
import type { Reading } from './useReading';

const PAUSE_MS = 600;

/**
 * The name the default goes with, once typing has stopped, so the picture does not change with
 * every letter. After a photo is chosen it stays, so the choices keep their places. `settle` takes
 * the name as it is: changing the choices once they are open would take the focus away.
 */
function useSettled(name: string, isChosen: boolean) {
  const [settled, setSettled] = useState(name);
  useEffect(() => {
    if (isChosen) {
      return undefined;
    }
    const timer = setTimeout(() => setSettled(name), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [name, isChosen]);
  return { settled, settle: () => setSettled(name) };
}

export interface CoverPickerProps {
  /** The course's name. The first choice, the default, goes with it. */
  title: string;
  /** The chosen photo of ours. Empty: the person's own picture if there is one, else the default. */
  photo: string;
  /** The address of the course's own picture: one just uploaded, or the one it has. */
  own: string | null;
  /** The person's own file on its way to being that picture. */
  reading: Reading;
  /** Has a picture made. Null or left out where that is not offered. */
  making?: Making | null;
  disabled?: boolean;
  /** The choices open beside the picture where there is room, as part of the form. */
  wide?: boolean;
  /** Empty goes back to the course's own picture. */
  onPhoto: (name: string) => void;
}

// Leave one choice for each extra action in the panel.
function photoCount(own: string | null, making: CoverPickerProps['making']): number {
  return PHOTOS - (own === null ? 0 : 1) - (making ? 1 : 0);
}

/** The picture that is going to be seen: the person's own, or one of the photos. */
function useCover({
  title,
  photo,
  own,
  making,
}: Pick<CoverPickerProps, 'title' | 'photo' | 'own' | 'making'>) {
  const count = photoCount(own, making);
  const { settled, settle } = useSettled(title, photo !== '');
  const photos = choicesOf(settled, photo, count);
  if (photo === '' && own !== null) {
    return { settle, photos, chosen: undefined, src: own, shows: C.own };
  }
  const cover = photos.find(({ name }) => name === photo) ?? photos[0];
  const chosen = cover?.name;
  return { settle, photos, chosen, src: cover?.src ?? '', shows: cover?.shows ?? '' };
}

function withUploadCancelled({ making, reading }: CoverPickerProps): Making | null {
  if (!making) {
    return null;
  }
  return {
    ...making,
    start: () => {
      reading.drop();
      making.start();
    },
  };
}

/** The course's picture with one button on it, which opens the pictures to choose from. */
export function CoverPicker(props: CoverPickerProps): JSX.Element {
  const { own, reading, disabled, wide } = props;
  const making = withUploadCancelled(props);
  const { settle, photos, chosen, src, shows } = useCover(props);
  const onPhoto = (name: string) => {
    reading.drop();
    making?.drop();
    props.onPhoto(name);
  };
  const { root, button, isOpen, toggle } = useCoverPanel();
  const press = () => {
    settle();
    toggle();
  };
  const id = useId();
  return (
    <S.Picker ref={root} role="group" aria-label={C.title} data-wide={wide || undefined}>
      <S.Frame>
        <img {...framed(src)} alt={C.now(shows)} />
        <S.Change
          ref={button}
          type="button"
          aria-label={C.changeLabel}
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          disabled={disabled}
          onClick={press}
        >
          <PencilIcon size={18} />
          {C.change}
        </S.Change>
      </S.Frame>
      {isOpen ? (
        <CoverPanel {...{ id, photos, chosen, own, disabled, onPhoto, reading, making }} />
      ) : null}
      <CoverAnswer answer={reading.answer ?? making?.answer ?? null} />
    </S.Picker>
  );
}
