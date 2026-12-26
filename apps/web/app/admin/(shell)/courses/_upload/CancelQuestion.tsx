'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { UPLOAD_COPY as C } from './upload-copy';

export interface CancelQuestionProps {
  /** The upload it is about, or null while nothing is asked. */
  uploadId: string | null;
  onCancel: (uploadId: string) => void;
  onClose: () => void;
}

/** Asked before what was sent of a video is thrown away. */
export const CancelQuestion = ({
  uploadId,
  onCancel,
  onClose,
}: CancelQuestionProps): JSX.Element => (
  <ConfirmDialog
    open={uploadId !== null}
    tone="danger"
    title={C.cancelTitle}
    message={C.cancelBody}
    confirmLabel={C.cancel}
    cancelLabel={C.keep}
    onClose={onClose}
    onConfirm={() => {
      onCancel(uploadId ?? '');
      onClose();
    }}
  />
);
