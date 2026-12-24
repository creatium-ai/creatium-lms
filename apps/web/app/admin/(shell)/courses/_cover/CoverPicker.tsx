'use client';

import { Notice, PencilIcon } from '@open-lms/maker-ui';
import { useEffect, useId, useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import { CoverPanel } from './CoverPanel';
import { choicesOf, PHOTOS } from './picture';
import { useCoverPanel } from './useCoverPanel';
import { useReading, type ReadingProps } from './useReading';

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

export interface CoverPickerProps extends ReadingProps {
  /** The course's name. The first choice, the default, goes with it. */
  title: string;
  /** The chosen photo of ours. Empty: the person's own picture if there is one, else the default. */
  photo: string;
  /** The address of the course's own picture: one just uploaded, or the one it has. */
  own: string | null;
  disabled?: boolean;
  /** The choices open beside the picture where there is room, as part of the form. */
  wide?: boolean;
  /** Empty goes back to the course's own picture. */
  onPhoto: (name: string) => void;
}

/** The picture that is going to be seen: the person's own, or one of the photos. */
function useCover({ title, photo, own }: Pick<CoverPickerProps, 'title' | 'photo' | 'own'>) {
  const count = own === null ? PHOTOS : PHOTOS - 1;
  const photos = choicesOf(useSettled(title, photo !== ''), photo, count);
  if (photo === '' && own !== null) {
    return { photos, chosen: undefined, src: own, shows: C.own };
  }
  const cover = photos.find(({ name }) => name === photo) ?? photos[0];
  return { photos, chosen: cover?.name, src: cover?.src, shows: cover?.shows ?? '' };
}

/** Stays when the pictures are closed, so a file that could not be read is never passed over. */
function Answer({ answer }: Pick<ReturnType<typeof useReading>, 'answer'>): JSX.Element {
  return (
    <S.Answer aria-live="assertive">
      {answer === 'unreadable' ? <Notice tone="warning">{C.unreadable}</Notice> : null}
      {answer === 'chosen' ? <VisuallyHidden>{C.chosen}</VisuallyHidden> : null}
    </S.Answer>
  );
}

/** The course's picture with one button on it, which opens the pictures to choose from. */
export function CoverPicker(props: CoverPickerProps): JSX.Element {
  const { own, disabled, wide } = props;
  const { photos, chosen, src, shows } = useCover(props);
  const { answer, read, drop } = useReading(props);
  const onPhoto = (name: string) => {
    drop();
    props.onPhoto(name);
  };
  const { root, button, isOpen, toggle } = useCoverPanel();
  const id = useId();
  return (
    <S.Picker ref={root} role="group" aria-label={C.title} data-wide={wide || undefined}>
      <S.Frame>
        <img src={src} alt={C.now(shows)} />
        <S.Change
          ref={button}
          type="button"
          aria-label={C.changeLabel}
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          disabled={disabled}
          onClick={toggle}
        >
          <PencilIcon size={18} />
          {C.change}
        </S.Change>
      </S.Frame>
      {isOpen ? (
        <CoverPanel {...{ id, photos, chosen, own, disabled, onPhoto }} onFile={read} />
      ) : null}
      <Answer answer={answer} />
    </S.Picker>
  );
}
