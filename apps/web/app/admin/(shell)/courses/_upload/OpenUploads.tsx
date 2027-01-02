'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as O from './open-styles';
import * as S from './styles';
import { keptFor, receivedText, UPLOAD_COPY as C } from './upload-copy';
import { useStalled } from './useStalled';

export interface OpenUploadsProps {
  uploads: readonly VideoUpload[];
  onCancel: (uploadId: string) => void;
  /** What one is for, on a page with uploads for more than one place. */
  about?: (upload: VideoUpload) => string;
  /** Where the page has no field of its own to choose the file again. */
  onGoOn?: (upload: VideoUpload) => void;
  canGoOn?: (upload: VideoUpload) => boolean;
}

function Row(props: OpenUploadsProps & { upload: VideoUpload }): JSX.Element {
  const { upload, about, onGoOn, canGoOn, onCancel } = props;
  const { fileName } = upload;
  const isStalled = useStalled(upload);
  return (
    <O.OpenRow>
      <div>
        <S.FileName>{fileName}</S.FileName>
        {about ? <S.Soft>{about(upload)}</S.Soft> : null}
        <S.Soft suppressHydrationWarning>
          {receivedText(upload)}. {keptFor(upload, Date.now())}.
        </S.Soft>
      </div>
      {upload.state === 'completing' && !isStalled ? null : (
        <S.Buttons>
          {onGoOn && canGoOn?.(upload) ? (
            <Button aria-label={`${C.carryOn}: ${fileName}`} onClick={() => onGoOn(upload)}>
              {C.carryOn}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            aria-label={`${C.cancel}: ${fileName}`}
            onClick={() => onCancel(upload.uploadId)}
          >
            {C.cancel}
          </Button>
        </S.Buttons>
      )}
    </O.OpenRow>
  );
}

/** Uploads of this course that stopped before the end, to carry on with or throw away. */
export function OpenUploads(props: OpenUploadsProps): JSX.Element | null {
  const { uploads, onGoOn, canGoOn } = props;
  // One that is being checked has no button, and neither has one whose place is gone.
  const hasButton = uploads.some((one) => one.state !== 'completing' && canGoOn?.(one));
  if (uploads.length === 0) {
    return null;
  }
  return (
    <section aria-label={C.open}>
      <S.Body>
        <S.Title>{C.open}</S.Title>
        {onGoOn && hasButton ? <S.Soft>{C.openHint}</S.Soft> : null}
        <O.Open>
          {uploads.map((upload) => (
            <Row key={upload.uploadId} {...props} upload={upload} />
          ))}
        </O.Open>
      </S.Body>
    </section>
  );
}
