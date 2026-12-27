'use client';

import { FileDrop, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { StorageText } from '../_deleted/StorageText';
import { percentOf } from './amounts';
import type { DeskState, UploadDesk } from './desk';
import * as S from './styles';
import { UPLOAD_COPY as C } from './upload-copy';

// Anything a file picker calls a video, so that a .mov is explained and not just greyed out.
const ACCEPT = 'video/*,.mp4,.m4v,.webm';

/** Where a file is chosen, and the moment before it is sent. */
export function Choosing({ desk, state }: { desk: UploadDesk; state: DeskState }): JSX.Element {
  const { stage, problem } = state;
  if (stage.kind === 'starting') {
    return (
      <S.Body>
        <S.FileName>{stage.fileName}</S.FileName>
        <S.Buttons>
          <Spinner aria-hidden="true" />
          <S.Soft>{C.starting}</S.Soft>
        </S.Buttons>
      </S.Body>
    );
  }
  return (
    <S.Body>
      <FileDrop
        label={C.file}
        hint={C.hint}
        dropText={C.drop}
        buttonLabel={C.choose}
        accept={ACCEPT}
        error={problem === null ? undefined : <StorageText>{problem}</StorageText>}
        value={null}
        onChange={(file) => (file ? void desk.choose(file) : undefined)}
      />
      {state.open.length > 0 ? <S.Soft>{C.lastWins}</S.Soft> : null}
    </S.Body>
  );
}

const TENTH = 10;
/** What a screen reader hears: each tenth of the way, and every change of state. Not each percent. */
export function saidOf({ stage, said }: DeskState): string {
  if (stage.kind === 'starting') {
    return C.starting;
  }
  if (stage.kind === 'paused') {
    return C.paused;
  }
  if (stage.kind !== 'sending') {
    return stage.kind === 'done' ? C.doneTitle : said;
  }
  const { phase, waiting } = stage.progress;
  if (waiting !== null) {
    return C[waiting];
  }
  const percent = percentOf(stage.progress);
  return phase === 'checking' ? C.checkingTitle : `${percent - (percent % TENTH)}% sent`;
}
