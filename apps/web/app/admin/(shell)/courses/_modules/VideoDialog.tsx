'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { UPLOAD_COPY } from '../_upload/upload-copy';
import * as U from '../_upload/styles';
import { EDITOR_COPY as C } from './editor-copy';
import type { PackageHost, Place } from './usePackageItem';
import { useVideoItem } from './useVideoItem';
import { useVideoClosing, VideoPart } from './VideoPart';

export interface VideoDialogProps {
  /** A lesson gets a new file in place of its own. A module gets one more lesson. */
  place: Place;
  packages: PackageHost;
  /** An upload that stopped before its end, to go on with. */
  only?: VideoUpload;
  onAdded: () => void;
  /** It was thrown away here. Another file can be chosen then, unless only this one would do. */
  onCancelled?: () => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Uploads a video into a place of the course: another file for a lesson, or the rest of one. */
export function VideoDialog(props: VideoDialogProps): JSX.Element {
  const { place, packages, only, onAdded, onCancelled, onClose, returnFocus } = props;
  const video = useVideoItem({ host: packages, place, only, onAdded, onCancelled, onClose });
  const { close, question, isIdle, isSaving } = useVideoClosing(video, onClose);
  const isDone = video.state.stage.kind === 'done';
  const button = (
    <Button variant={isDone ? 'primary' : 'tertiary'} onClick={close}>
      {isDone ? C.done : C.cancel}
    </Button>
  );
  const before = (
    <>
      {place.kind === 'item' ? <Notice tone="warning">{C.startAgain}</Notice> : null}
      {only ? <U.Soft>{C.sameFile(only.fileName)}</U.Soft> : null}
      {packages.note ? <U.Soft>{packages.note}</U.Soft> : null}
    </>
  );
  return (
    <>
      <Dialog
        open
        dividers
        busy={isSaving}
        title={only ? C.carryOnTitle : UPLOAD_COPY.replace}
        onClose={close}
        returnFocus={returnFocus}
        actions={isIdle ? button : undefined}
      >
        <VideoPart video={video} before={before} />
      </Dialog>
      {question}
    </>
  );
}
