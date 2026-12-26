'use client';

import { PencilIcon } from '@open-lms/maker-ui';
import { useEffect, useId, useState, type JSX } from 'react';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import { CoverAnswer } from './CoverAnswer';
import { CoverPanel } from './CoverPanel';
import { choicesOf, framed, PHOTOS } from './picture';
import { useCoverPanel } from './useCoverPanel';
import type { Reading } from './useReading';

const PAUSE_MS = 600;

/**
 * The name the default goes with, once typing has stopped, so the picture does not change with
 * every letter. After a photo is chosen it stays, so the choices keep their places. `settle` does
 * not wait: once the choices are open, a change would take the focus away from the chosen one.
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
  const settle = () => {
    if (!isChosen) {
      setSettled(name);
    }
  };
  return { settled, settle };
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
  disabled?: boolean;
  /** The choices open beside the picture where there is room, as part of the form. */
  wide?: boolean;
  /** Empty goes back to the course's own picture. */
  onPhoto: (name: string) => void;
}

/** The picture that is going to be seen: the person's own, or one of the photos. */
function useCover({ title, photo, own }: Pick<CoverPickerProps, 'title' | 'photo' | 'own'>) {
  const count = own === null ? PHOTOS : PHOTOS - 1;
  const { settled, settle } = useSettled(title, photo !== '');
  const photos = choicesOf(settled, photo, count);
  if (photo === '' && own !== null) {
    return { settle, photos, chosen: undefined, src: own, shows: C.own };
  }
  const cover = photos.find(({ name }) => name === photo) ?? photos[0];
  const chosen = cover?.name;
  return { settle, photos, chosen, src: cover?.src ?? '', shows: cover?.shows ?? '' };
}

/** The course's picture with one button on it, which opens the pictures to choose from. */
export function CoverPicker(props: CoverPickerProps): JSX.Element {
  const { own, reading, disabled, wide } = props;
  const { settle, photos, chosen, src, shows } = useCover(props);
  const onPhoto = (name: string) => {
    reading.drop();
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
      {isOpen ? <CoverPanel {...{ id, photos, chosen, own, disabled, onPhoto, reading }} /> : null}
      <CoverAnswer answer={reading.answer} />
    </S.Picker>
  );
}
