'use client';

import type { LessonFile } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { Problem } from '../_form/CourseForm';
import { Soft } from '../_upload/styles';
import { useClosing } from '../_upload/useClosing';
import { FILE_COPY as C } from './file-copy';
import { FilePart } from './FilePart';
import { isOnItsWay, useFileUpload } from './useFileUpload';

export interface ReplaceFileDialogProps {
  /** What stays, and who gets the new file. */
  lead: string;
  busy?: boolean;
  /** Why the new file did not take the place of the old one. */
  problem?: string | null;
  onReplace: (file: LessonFile) => void;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** Puts another file in the place of the one a lesson has. */
export function ReplaceFileDialog(props: ReplaceFileDialogProps): JSX.Element {
  const { lead, busy = false, problem = null, onReplace, onClose, returnFocus } = props;
  const upload = useFileUpload();
  const { file } = upload;
  const isSending = isOnItsWay(upload.stage);
  const closing = useClosing({ isSending, words: C.closing, cancel: upload.cancel, onClose });
  return (
    <>
      <Dialog
        open
        dividers
        busy={busy}
        title={C.replace}
        onClose={closing.close}
        returnFocus={returnFocus}
        actions={
          <>
            <Button variant="tertiary" onClick={closing.close}>
              Cancel
            </Button>
            <Button
              disabled={file === null}
              loading={busy}
              busyLabel={C.replacing}
              onClick={() => (file ? onReplace(file) : undefined)}
            >
              {C.replaceButton}
            </Button>
          </>
        }
      >
        <Soft>{lead}</Soft>
        <FilePart upload={upload} />
        <Problem text={problem} />
      </Dialog>
      {closing.question}
    </>
  );
}
