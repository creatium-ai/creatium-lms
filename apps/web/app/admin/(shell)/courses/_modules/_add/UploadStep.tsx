'use client';

import type { JSX, ReactNode } from 'react';
import { itemAt } from '../changes';
import type { Draft, DraftItem, DraftModule } from '../draft';
import type { VideoItem } from '../useVideoItem';
import { VideoPart } from '../VideoPart';
import { ADD_COPY as C } from './add-copy';
import * as S from './add-styles';
import { UploadedName } from './UploadedName';

export interface UploadStepProps {
  video: VideoItem;
  draft: Draft;
  module: DraftModule;
  onRename: (item: DraftItem, module: DraftModule) => void;
  /** Which module it goes to, where there is more than one. */
  into: ReactNode;
  /** What happens before the file is sent. */
  note: string | null;
  isFull: boolean;
}

/** A video to choose, which is sent at once, and then how far that is. */
export function UploadStep(props: UploadStepProps): JSX.Element {
  const { video, draft, module, onRename, into, note, isFull } = props;
  const { stage } = video.state;
  const isAsking = stage.kind === 'choosing';
  const added = stage.kind === 'done' && stage.course.uploaded;
  const item = added ? itemAt(draft, added.itemId) : undefined;
  return (
    <>
      {isAsking && isFull ? null : <VideoPart video={video} />}
      {item ? (
        <UploadedName key={item.key} item={item} onRename={(named) => onRename(named, module)} />
      ) : null}
      {isAsking ? into : null}
      {isAsking && !isFull ? (
        <S.Note>{note ? `${C.startsAtOnce} ${note}` : C.startsAtOnce}</S.Note>
      ) : null}
    </>
  );
}
