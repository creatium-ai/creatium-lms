'use client';

import type { PictureBody } from '@open-lms/contracts';
import { Notice, UploadIcon } from '@open-lms/maker-ui';
import { useEffect, useId, useRef, useState, type JSX } from 'react';
import { ChooseButton } from '../../brand/_screen/PictureButtons';
import { shrink } from '../../brand/_screen/shrink';
import { VisuallyHidden } from '../../../_ui/parts';
import { COVER_COPY as C } from './cover-copy';
import * as S from './cover-styles';
import type { Photo } from './defaults';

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

type Answer = 'chosen' | 'unreadable' | null;

/** Opens a file, makes it small enough to send, and says what came of it. */
function useReading(onUpload: (picture: PictureBody) => void) {
  const [answer, setAnswer] = useState<Answer>(null);
  const read = async (file: File) => {
    const picture = await shrink(file, 'cover');
    setAnswer(picture ? 'chosen' : 'unreadable');
    if (picture) {
      onUpload(picture);
    }
  };
  return { answer, read };
}

export interface CoverPanelProps extends PhotosProps {
  id: string;
  onUpload: (picture: PictureBody) => void;
}

/** The pictures a course can be given, and a way to upload another. It opens at the chosen one. */
export function CoverPanel({ id, onUpload, ...photos }: CoverPanelProps): JSX.Element {
  const panel = useRef<HTMLDivElement>(null);
  const { answer, read } = useReading(onUpload);
  useEffect(() => {
    panel.current?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <S.Panel ref={panel} id={id}>
      <S.Grid>
        <Photos {...photos} />
        <ChooseButton
          label={C.uploadLabel}
          onFile={read}
          render={(choose, reading) => (
            <S.Upload
              type="button"
              aria-label={C.uploadLabel}
              aria-busy={reading}
              disabled={photos.disabled}
              onClick={choose}
            >
              <UploadIcon size={20} />
              {C.upload}
            </S.Upload>
          )}
        />
      </S.Grid>
      <div aria-live="assertive">
        {answer === 'unreadable' ? <Notice tone="warning">{C.unreadable}</Notice> : null}
        {answer === 'chosen' ? <VisuallyHidden>{C.chosen}</VisuallyHidden> : null}
      </div>
    </S.Panel>
  );
}
