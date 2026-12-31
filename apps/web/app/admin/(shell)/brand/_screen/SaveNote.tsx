'use client';

import { Button } from '@open-lms/maker-ui';
import { useRef, type JSX } from 'react';
import { COPY } from './copy';
import type { SavesItself } from './last-change';
import { Failure } from './Outcome';
import * as S from './save-styles';
import type { SaveState } from './use-autosave';
import type { BrandDraft } from './use-brand';

const WORDS = { saving: COPY.saving, saved: COPY.saved, undone: COPY.undone, failed: '' } as const;

const stateOf = ({ saving }: BrandDraft, of: SavesItself): Partial<SaveState> =>
  saving?.of === of ? saving : {};

/** Beside what was changed: whether it is saved, with the way back or another try. */
export function SaveNote({ brand, of }: { brand: BrandDraft; of: SavesItself }): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  const { kind, message: failed } = stateOf(brand, of);
  /** The button goes away, and the focus must not go with it. */
  const press = (action: () => unknown) => () => {
    place.current?.focus({ preventScroll: true });
    void action();
  };
  return (
    <S.Note ref={place} tabIndex={-1}>
      <span role="status">{kind ? WORDS[kind] : ''}</span>
      {failed && (
        <div role="alert">
          <Failure message={failed} />
        </div>
      )}
      {kind === 'saved' && (
        <Button
          size="sm"
          variant="tertiary"
          aria-label={COPY.undoNames[of]}
          onClick={press(brand.undoSaved)}
        >
          {COPY.undo}
        </Button>
      )}
      {failed && !failed.reload && (
        <Button size="sm" variant="tertiary" onClick={press(brand.saveAgain)}>
          {COPY.tryAgain}
        </Button>
      )}
    </S.Note>
  );
}
