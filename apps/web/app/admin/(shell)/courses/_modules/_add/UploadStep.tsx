'use client';

import type { JSX, ReactNode } from 'react';
import type { VideoItem } from '../useVideoItem';
import { VideoPart } from '../VideoPart';
import { ADD_COPY as C } from './add-copy';
import * as S from './add-styles';

export interface UploadStepProps {
  video: VideoItem;
  /** Which module it goes to, where there is more than one. */
  into: ReactNode;
  /** What happens before the file is sent. */
  note: string | null;
  isFull: boolean;
}

/** A video to choose, which is sent at once, and then how far that is. */
export function UploadStep({ video, into, note, isFull }: UploadStepProps): JSX.Element {
  const isAsking = video.state.stage.kind === 'choosing';
  return (
    <>
      {isAsking && isFull ? null : <VideoPart video={video} />}
      {isAsking ? into : null}
      {isAsking && !isFull ? (
        <S.Note>{note ? `${C.startsAtOnce} ${note}` : C.startsAtOnce}</S.Note>
      ) : null}
    </>
  );
}
