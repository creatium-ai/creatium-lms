'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useEffect, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import * as S from '../_modules/package-part-styles';
import { Choosing, Refused, saidOf } from '../_package/Choosing';
import { PACKAGE_COPY as P } from '../_package/package-copy';
import { Working } from '../_package/Working';
import * as U from '../_upload/styles';
import { useClosing } from '../_upload/useClosing';
import { ADD_PACKAGE_COPY as C } from './copy';
import type { UploadSession } from './package-choices';
import { useLibraryPackageUpload } from './useLibraryPackageUpload';

type Upload = ReturnType<typeof useLibraryPackageUpload>;

/** No answer came. The same file goes again under the same key, so it is never added twice. */
function Unconfirmed({ refused, retry, another }: Upload): JSX.Element {
  const reasons = refused?.reasons ?? [C.maybeThere];
  const action = (
    <S.Below>
      <U.Buttons>
        <Button onClick={retry}>{P.retry}</Button>
        <Button variant="secondary" onClick={another}>
          {C.another}
        </Button>
      </U.Buttons>
    </S.Below>
  );
  return <Refused fileName="" title={P.unconfirmed} reasons={reasons} action={action} />;
}

function Stage(upload: Upload): JSX.Element | null {
  const { stage, refused, choose, another, retry, cancel } = upload;
  switch (stage.kind) {
    case 'uncertain':
      return <Unconfirmed {...upload} />;
    case 'choosing':
      return (
        <>
          {refused ? <Refused {...refused} /> : null}
          <S.Plain>
            <Choosing onChoose={choose} onWrong={another} hint={P.moduleHint} takeFocus={false} />
          </S.Plain>
        </>
      );
    case 'done':
      return null;
    default:
      return (
        <S.Plain>
          <Working stage={stage} onRetry={retry} onCancel={cancel} />
        </S.Plain>
      );
  }
}

/** Closing the dialog, which is asked first while the package is on its way. */
function usePackageClosing({ stage, isSecondTry, another }: Upload, onClose: () => void) {
  const during = stage.kind === 'checking' ? stage.kind : 'sending';
  const isSending = stage.kind === during;
  const words = C.closing[during === 'sending' && isSecondTry ? 'sendingAgain' : during];
  return useClosing({ isSending, words, cancel: another, onClose });
}

export interface AddPackageDialogProps {
  /** What this page has sent so far, also from a window that was closed. */
  session: UploadSession;
  onAdded: (title: string) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Adds a SCORM, cmi5 or H5P package to the library: it is sent as soon as it is chosen. */
export function AddPackageDialog(props: AddPackageDialogProps): JSX.Element {
  const { session, onAdded, onClose, returnFocus } = props;
  const upload = useLibraryPackageUpload(session);
  const closing = usePackageClosing(upload, onClose);
  const title = upload.stage.kind === 'done' ? upload.stage.item.title : null;
  // Only once it is there: `onAdded` is a new function at every draw.
  useEffect(() => {
    if (title !== null) {
      onAdded(title);
    }
  }, [title]);
  return (
    <>
      <Dialog
        open
        title={C.title}
        description={C.lead}
        onClose={closing.close}
        returnFocus={returnFocus}
      >
        <S.PackageArea>
          <Stage {...upload} />
          <VisuallyHidden role="status">{saidOf(upload.stage, '')}</VisuallyHidden>
        </S.PackageArea>
      </Dialog>
      {closing.question}
    </>
  );
}
