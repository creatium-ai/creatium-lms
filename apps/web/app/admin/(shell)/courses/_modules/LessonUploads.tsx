'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useRef, useState, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { browserApi, cancelUpload } from '../_upload/api';
import { CancelQuestion } from '../_upload/CancelQuestion';
import { throwAway } from '../_upload/ending';
import { OpenUploads } from '../_upload/OpenUploads';
import { forget } from '../_upload/same-file';
import { UPLOAD_COPY } from '../_upload/upload-copy';
import type { Draft } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import type { PackageHost, Place } from './usePackageItem';
import { VideoDialog } from './VideoDialog';

/** What an upload is for, by its name here. Null once that is not in the course any more. */
export function purposeOf(draft: Draft, { moduleId, itemId }: VideoUpload): string | null {
  const at = draft.findIndex(({ id }) => id !== null && id === moduleId);
  const module = draft[at];
  if (module) {
    return C.uploadInto(C.moduleLabel(at + 1, module.title));
  }
  const item = draft.flatMap(({ items }) => items).find(({ id }) => id !== null && id === itemId);
  return item ? C.uploadFor(item.title) : null;
}

const placeOf = ({ moduleId, itemId }: VideoUpload): Place =>
  moduleId === undefined
    ? { kind: 'item', idIn: () => itemId ?? null }
    : { kind: 'module', idIn: () => moduleId };

export interface LessonUploadsProps {
  draft: Draft;
  uploads: readonly VideoUpload[];
  packages: PackageHost;
  /** Has the focus once the upload it was on is gone. */
  heading: RefObject<HTMLElement | null>;
}

/** Throwing one away, and leaving out what is over. */
function useGone({ packages, heading }: LessonUploadsProps) {
  // The list comes with the page, which is read again after this. Until then these are left out.
  const [gone, setGone] = useState<readonly string[]>([]);
  const [going, setGoing] = useState<VideoUpload | null>(null);
  const [said, setSaid] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // As it is when an answer comes, and not as it was when the question was asked.
  const goingNow = useRef<string | null>(null);
  const goOn = (upload: VideoUpload | null) => {
    goingNow.current = upload?.uploadId ?? null;
    setGoing(upload);
  };
  const leaveOut = (uploadId: string) => setGone((before) => [...before, uploadId]);
  const isOver = (uploadId: string) => {
    forget(uploadId);
    leaveOut(uploadId);
    if (goingNow.current === null || goingNow.current === uploadId) {
      goOn(null);
      heading.current?.focus();
    }
    packages.refresh();
  };
  const isCancelled = (uploadId: string) => {
    setSaid(UPLOAD_COPY.cancelled);
    isOver(uploadId);
  };
  const cancel = async (uploadId: string) => {
    const result = await throwAway({ ...browserApi, cancel: cancelUpload }, uploadId);
    if (result === 'cancelled') {
      setNotice(null);
      isCancelled(uploadId);
      return;
    }
    setNotice(result === 'kept' ? UPLOAD_COPY.notCancelled : C.finishedFirst);
    if (result !== 'kept') {
      isOver(uploadId);
    }
  };
  return { gone, going, goOn, said, notice, cancel, isCancelled, leaveOut };
}

/** Videos for a module or a lesson that stopped before the end, to go on with or throw away. */
export function LessonUploads(props: LessonUploadsProps): JSX.Element {
  const { draft, uploads, packages, heading } = props;
  const [cancelling, setCancelling] = useState<string | null>(null);
  const { gone, going, goOn, said, notice, cancel, isCancelled, leaveOut } = useGone(props);
  return (
    <>
      <OpenUploads
        uploads={uploads.filter(({ uploadId }) => !gone.includes(uploadId))}
        about={(upload) => purposeOf(draft, upload) ?? C.uploadNowhere}
        canGoOn={(upload) => purposeOf(draft, upload) !== null}
        onGoOn={goOn}
        onCancel={setCancelling}
      />
      {notice !== null ? (
        <div role="alert">
          <Notice tone="warning">{notice}</Notice>
        </div>
      ) : null}
      <VisuallyHidden role="status">{said}</VisuallyHidden>
      <CancelQuestion
        uploadId={cancelling}
        onCancel={(id) => void cancel(id)}
        onClose={() => setCancelling(null)}
      />
      {going ? (
        <VideoDialog
          place={placeOf(going)}
          packages={packages}
          only={going}
          onAdded={() => leaveOut(going.uploadId)}
          onCancelled={() => isCancelled(going.uploadId)}
          onClose={() => goOn(null)}
          returnFocus={heading}
        />
      ) : null}
    </>
  );
}
