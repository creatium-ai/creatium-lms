'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { Breadcrumbs, ConfirmDialog, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { StorageText } from '../_deleted/StorageText';
import { Page } from '../_form/styles';
import { COURSES_PATH } from '../_list/list-state';
import { startUpload } from './api';
import { AskLive } from './AskLive';
import { useCloseWarning, useHeldBack, useHeldLinks, useScreenOn } from './browser';
import { CancelQuestion } from './CancelQuestion';
import { Choosing, saidOf } from './Choosing';
import type { DeskState, UploadDesk } from './desk';
import { canCancel, uploadAt } from './desk-state';
import { Done } from './Done';
import { OpenUploads } from './OpenUploads';
import { Sending } from './Sending';
import { UPLOAD_COPY as C } from './upload-copy';
import { useDesk } from './useDesk';
import { useSameFile } from './useSameFile';

export interface UploadScreenProps {
  course: { id: string; title: string; published: boolean };
  /** What the course opens before this upload. */
  has: 'nothing' | 'link' | 'video';
  /** The file it has now has captions, which go with it. */
  hasCaptions?: boolean;
  open: readonly VideoUpload[];
}

function Header({ course, has }: Omit<UploadScreenProps, 'open'>): JSX.Element {
  const title = has === 'video' ? C.replace : C.upload;
  const trail = [
    { label: 'Courses', href: COURSES_PATH },
    { label: course.title, href: coursePath(course.id) },
    { label: title },
  ];
  return (
    <PageHeader
      title={title}
      description={has === 'video' ? undefined : C.lead}
      breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
    />
  );
}

function useQuestions(desk: UploadDesk, state: DeskState) {
  const { stage } = state;
  const router = useRouter();
  const [leaving, setLeaving] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  // Checking goes on without this page, so only sending is worth asking about.
  const sending =
    stage.kind === 'starting' || (stage.kind === 'sending' && stage.progress.phase === 'sending');
  useCloseWarning(sending);
  useHeldLinks(sending, setLeaving);
  useHeldBack(sending, setLeaving);
  useScreenOn(stage.kind === 'sending');
  const questions = (
    <>
      <ConfirmDialog
        open={leaving !== null}
        title={C.leaveTitle}
        message={C.leaveBody}
        confirmLabel={C.leave}
        cancelLabel={C.stay}
        onClose={() => setLeaving(null)}
        onConfirm={() => router.push(leaving ?? COURSES_PATH)}
      />
      <CancelQuestion
        uploadId={canCancel(state, cancelling) ? cancelling : null}
        onCancel={(id) => void desk.cancel(id)}
        onClose={() => setCancelling(null)}
      />
    </>
  );
  return { questions, askCancel: setCancelling };
}

/** What the upload will change, for as long as that is still ahead. */
function Ahead({ course, has, hasCaptions }: Omit<UploadScreenProps, 'open'>): JSX.Element {
  const effects = [
    ...(has === 'video' ? [C.replaceLead] : []),
    ...(hasCaptions ? [C.captionsGo] : []),
    ...(course.published ? [C.published] : []),
  ];
  return (
    <>
      {has === 'link' ? <Notice tone="warning">{C.overLink}</Notice> : null}
      {effects.length > 0 ? <Notice tone="info">{effects.join(' ')}</Notice> : null}
    </>
  );
}

function Current(props: {
  desk: UploadDesk;
  state: DeskState;
  onCancel: (uploadId: string) => void;
}): JSX.Element {
  const { desk, state, onCancel } = props;
  const { stage } = state;
  if (stage.kind === 'done') {
    return <Done course={stage.course} />;
  }
  if (stage.kind === 'asking') {
    return (
      <AskLive
        upload={stage.upload}
        onPutIn={() => void desk.resume()}
        onCancel={() => onCancel(stage.upload.uploadId)}
      />
    );
  }
  if (stage.kind !== 'sending' && stage.kind !== 'paused') {
    return (
      <Choosing desk={desk} state={state} note={state.open.length > 0 ? C.lastWins : undefined} />
    );
  }
  return (
    <Sending
      stage={stage}
      onPause={desk.pause}
      onResume={() => void desk.resume()}
      onCancel={() => onCancel(stage.upload.uploadId)}
    />
  );
}

/** Uploads a video into a course, or a new file in place of the one it has. */
export function UploadScreen({ course, has, hasCaptions, open }: UploadScreenProps): JSX.Element {
  const { desk, state } = useDesk(
    { start: (body) => startUpload({ courseId: course.id }, body) },
    open,
    course,
  );
  const { stage, problem } = state;
  const { questions, askCancel } = useQuestions(desk, state);
  const at = uploadAt(stage);
  const picker = useSameFile(desk);
  const isBusy = at !== null || stage.kind === 'starting';
  const others = state.open.filter(({ uploadId }) => uploadId !== at?.uploadId);
  const known = { ...course, published: course.published || state.live === true };
  return (
    <Page>
      <Header course={course} has={has} />
      {stage.kind === 'done' ? null : <Ahead course={known} has={has} hasCaptions={hasCaptions} />}
      {problem !== null && at ? (
        <div role="alert">
          <Notice tone="warning">
            <StorageText>{problem}</StorageText>
          </Notice>
        </div>
      ) : null}
      <Current desk={desk} state={state} onCancel={askCancel} />
      <OpenUploads
        uploads={others}
        onGoOn={picker.ask}
        canGoOn={() => !isBusy}
        onCancel={askCancel}
      />
      {picker.input}
      <VisuallyHidden role="status">{saidOf(state)}</VisuallyHidden>
      {questions}
    </Page>
  );
}
