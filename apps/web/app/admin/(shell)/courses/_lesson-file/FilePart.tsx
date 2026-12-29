'use client';

import type { LessonFile } from '@open-lms/contracts';
import { Button, FileDrop, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { PackageArea, Plain } from '../_modules/package-part-styles';
import { KindIcon } from '../_outline/KindIcon';
import { KindTile } from '../_outline/outline-styles';
import { Refused } from '../_package/Choosing';
import { Area } from '../_package/styles';
import { tenthsText } from '../_upload/amounts';
import { Meter } from '../_upload/Meter';
import { Soft } from '../_upload/styles';
import { aboutFile, FILE_COPY as C } from './file-copy';
import * as S from './file-styles';
import { mayRetry, refusalText } from './refusals';
import type { FileStage } from './run';
import type { FileUpload } from './useFileUpload';

const ACCEPT = '.pdf,.docx,.pptx';

function Choosing({ upload }: { upload: FileUpload }): JSX.Element {
  const area = useRef<HTMLDivElement>(null);
  // The button that had focus went with the upload that was canceled or added.
  const takeFocus = upload.said !== '';
  useEffect(() => {
    if (takeFocus) {
      area.current?.focus();
    }
  }, [takeFocus]);
  return (
    <Plain>
      <Area ref={area} tabIndex={-1}>
        <FileDrop
          label={C.file}
          hint={C.hint}
          dropText={C.drop}
          buttonLabel={C.choose}
          accept={ACCEPT}
          messages={{ type: (file) => C.notTaken(file.name) }}
          value={null}
          onChange={(file) => (file ? upload.choose(file) : undefined)}
          onReject={upload.forget}
        />
      </Area>
    </Plain>
  );
}

function NotTaken({ upload }: { upload: FileUpload }): JSX.Element | null {
  const { refused, retry } = upload;
  if (!refused) {
    return null;
  }
  const again = (
    <S.Retry>
      <Button variant="secondary" onClick={retry}>
        {C.retry}
      </Button>
    </S.Retry>
  );
  return (
    <Refused
      fileName={refused.fileName}
      reasons={[refusalText(refused)]}
      action={mayRetry(refused) ? again : undefined}
    />
  );
}

interface CardProps {
  name: string;
  about?: string;
  /** Which part of the upload this is: focus comes to the name when the button that had it goes. */
  at: string;
  action?: ReactNode;
  children?: ReactNode;
}

function FileCard({ name, about, at, action, children }: CardProps): JSX.Element {
  const title = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) {
      title.current?.focus();
    }
  }, [at]);
  return (
    <S.Card>
      <KindTile>
        <KindIcon kind="file" />
      </KindTile>
      <div>
        <S.Name ref={title} tabIndex={-1}>
          {name}
        </S.Name>
        {about ? <Soft>{about}</Soft> : null}
      </div>
      {action}
      {children}
    </S.Card>
  );
}

type SendingProps = Pick<FileUpload, 'retry' | 'cancel'> & {
  stage: Extract<FileStage, { kind: 'sending' }>;
};

function Sending({ stage, retry, cancel }: SendingProps): JSX.Element {
  const { fileName, isStalled, sent, secondsLeft } = stage;
  return (
    <FileCard
      name={fileName}
      at={isStalled ? 'stalled' : stage.kind}
      action={
        <Button size="sm" variant="secondary" onClick={cancel}>
          {C.cancel}
        </Button>
      }
    >
      <S.Progress>
        <Meter name={fileName} sent={sent} secondsLeft={secondsLeft} still={isStalled} />
        {isStalled ? (
          <Notice tone="warning">
            {C.stalled}
            <S.Retry>
              <Button variant="secondary" onClick={retry}>
                {C.retry}
              </Button>
            </S.Retry>
          </Notice>
        ) : null}
      </S.Progress>
    </FileCard>
  );
}

interface ReadyProps {
  file: LessonFile;
  busy: boolean;
  onAnother: () => void;
}

const Ready = ({ file, busy, onAnother }: ReadyProps): JSX.Element => (
  <FileCard
    name={file.fileName}
    about={aboutFile(file)}
    at="ready"
    action={
      <Button size="sm" variant="secondary" disabled={busy} onClick={onAnother}>
        {C.another}
      </Button>
    }
  />
);

export interface FilePartProps {
  upload: FileUpload;
  /** What has the file is being saved, so no other can be chosen now. */
  busy?: boolean;
}

function Shown({ upload, busy = false }: FilePartProps): JSX.Element {
  const { stage, retry, cancel, again } = upload;
  switch (stage.kind) {
    case 'choosing':
      return <Choosing upload={upload} />;
    case 'sending':
      return <Sending {...{ stage, retry, cancel }} />;
    case 'checking':
      return <FileCard name={stage.fileName} about={`${C.checking}…`} at={stage.kind} />;
    default:
      return <Ready file={stage.file} busy={busy} onAnother={again} />;
  }
}

function saidOf({ stage, said }: FileUpload): string {
  switch (stage.kind) {
    case 'sending':
      return stage.isStalled ? C.stalled : tenthsText(stage.sent);
    case 'checking':
      return C.checking;
    case 'ready':
      return C.ready;
    default:
      return said;
  }
}

/** Choosing a file, sending it, and the file once the LMS has it. */
export function FilePart({ upload, busy }: FilePartProps): JSX.Element {
  return (
    <PackageArea>
      <NotTaken upload={upload} />
      <Shown upload={upload} busy={busy} />
      <VisuallyHidden role="status">{saidOf(upload)}</VisuallyHidden>
    </PackageArea>
  );
}
