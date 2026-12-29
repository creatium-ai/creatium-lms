'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import * as S from './styles';
import { UPLOAD_COPY as C } from './upload-copy';

export interface AskLiveProps {
  upload: VideoUpload;
  onPutIn: () => void;
  onCancel: () => void;
}

/** The file is on the LMS, and the course was published before it was: does it go in all the same? */
export function AskLive({ upload, onPutIn, onCancel }: AskLiveProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  // It can come long after the person last looked, and nothing here had the focus.
  useEffect(() => title.current?.focus(), []);
  return (
    <S.Body>
      <S.Title ref={title} tabIndex={-1}>
        {C.liveTitle}
      </S.Title>
      <S.FileName>{upload.fileName}</S.FileName>
      <div role="alert">
        <Notice tone="warning">{C.liveBody}</Notice>
      </div>
      <S.Buttons>
        <Button onClick={onPutIn}>{C.putIn}</Button>
        <Button variant="tertiary" onClick={onCancel}>
          {C.cancel}
        </Button>
      </S.Buttons>
    </S.Body>
  );
}
