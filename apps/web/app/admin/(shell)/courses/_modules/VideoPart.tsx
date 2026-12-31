'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import type { CompletedUpload } from '../../../../_api/course-shape';
import { VisuallyHidden } from '../../../_ui/parts';
import { StorageText } from '../_deleted/StorageText';
import { AskLive } from '../_upload/AskLive';
import { CancelQuestion } from '../_upload/CancelQuestion';
import { Choosing, saidOf } from '../_upload/Choosing';
import type { Stage, UploadDesk } from '../_upload/desk';
import { canCancel } from '../_upload/desk-state';
import { aboutFile } from '../_upload/Done';
import { Sending } from '../_upload/Sending';
import * as U from '../_upload/styles';
import { UPLOAD_COPY } from '../_upload/upload-copy';
import { useClosing } from '../_upload/useClosing';
import { EDITOR_COPY as C } from './editor-copy';
import * as S from './package-part-styles';
import type { VideoItem } from './useVideoItem';

function Done({ course }: { course: CompletedUpload }): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  // The button that had focus is gone.
  useEffect(() => title.current?.focus(), []);
  const { uploaded } = course;
  const item = uploaded?.course.modules
    .flatMap(({ items }) => items)
    .find(({ id }) => id === uploaded.itemId);
  return (
    <>
      <U.Title ref={title} tabIndex={-1}>
        {UPLOAD_COPY.doneTitle}
      </U.Title>
      {item ? (
        <>
          <U.FileName>{item.title}</U.FileName>
          <U.Soft>{aboutFile(item.content)}</U.Soft>
        </>
      ) : null}
    </>
  );
}

const isRunning = (stage: Stage): stage is RunningProps['stage'] =>
  stage.kind === 'sending' || stage.kind === 'paused' || stage.kind === 'asking';

interface RunningProps {
  desk: UploadDesk;
  stage: Extract<Stage, { upload: VideoUpload }>;
  problem: string | null;
  /** Who sees the video, once it goes in. */
  note: string | null;
  onCancel: (uploadId: string) => void;
}

const Running = ({ desk, stage, problem, note, onCancel }: RunningProps): JSX.Element => (
  <>
    {problem !== null ? (
      <div role="alert">
        <Notice tone="warning">
          <StorageText>{problem}</StorageText>
        </Notice>
      </div>
    ) : null}
    {stage.kind === 'asking' && note ? <U.Soft>{note}</U.Soft> : null}
    <S.Plain>
      {stage.kind === 'asking' ? (
        <AskLive
          upload={stage.upload}
          onPutIn={() => void desk.resume()}
          onCancel={() => onCancel(stage.upload.uploadId)}
        />
      ) : (
        <Sending
          stage={stage}
          onPause={desk.pause}
          onResume={() => void desk.resume()}
          onCancel={() => onCancel(stage.upload.uploadId)}
        />
      )}
    </S.Plain>
  </>
);

export interface VideoPartProps {
  video: VideoItem;
  /** What to know before a file is chosen. */
  before?: ReactNode;
}

/** Choosing a video, sending it and what came of that, inside a dialog. */
export function VideoPart({ video, before }: VideoPartProps): JSX.Element {
  const { desk, state, note } = video;
  const { stage, problem, said } = state;
  const [cancelling, setCancelling] = useState<string | null>(null);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said === UPLOAD_COPY.cancelled) {
      // The button that had focus went with the upload.
      area.current?.focus();
    }
  }, [said]);
  return (
    <S.PackageArea ref={area} tabIndex={-1}>
      {stage.kind === 'choosing' ? before : null}
      {stage.kind === 'done' ? <Done course={stage.course} /> : null}
      {isRunning(stage) ? (
        <Running {...{ desk, stage, problem, note }} onCancel={setCancelling} />
      ) : null}
      {stage.kind === 'choosing' || stage.kind === 'starting' ? (
        <S.Plain>
          <Choosing desk={desk} state={state} />
        </S.Plain>
      ) : null}
      <VisuallyHidden role="status">{saidOf(state)}</VisuallyHidden>
      <CancelQuestion
        uploadId={canCancel(state, cancelling) ? cancelling : null}
        onCancel={(id) => void video.cancel(id)}
        onClose={() => setCancelling(null)}
      />
    </S.PackageArea>
  );
}

const LEAVING = {
  sending: { title: UPLOAD_COPY.leaveTitle, message: UPLOAD_COPY.leaveBody },
  checking: { title: C.closeCheckingTitle, message: C.closeChecking },
} as const;

/** Closing a dialog while its video is on the way: asked first, as that stops the sending. */
export function useVideoClosing({ state, settle }: VideoItem, onClose: () => void) {
  const { stage } = state;
  const during = stage.kind === 'sending' ? stage.progress.phase : null;
  const leave = () => {
    onClose();
    settle();
  };
  const closing = useClosing({
    isSending: during !== null,
    isLost: during === 'sending',
    words: { ...LEAVING[during ?? 'sending'], confirmLabel: UPLOAD_COPY.leave },
    onClose: leave,
  });
  return {
    ...closing,
    /** Nothing is on its way, so the dialog has its buttons. */
    isIdle: stage.kind === 'choosing' || stage.kind === 'done',
    /** What was changed is being saved, which has to end first. */
    isSaving: stage.kind === 'starting',
  };
}
