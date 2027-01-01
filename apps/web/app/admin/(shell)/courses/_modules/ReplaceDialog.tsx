'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { shownId } from '../_package/found';
import { PACKAGE_COPY as P } from '../_package/package-copy';
import { pageOf, type DraftItem } from './draft';
import { ADD_COPY } from './_add/add-copy';
import { EDITOR_COPY as C } from './editor-copy';
import { usePackageClosing } from './PackagePart';
import { ReplacingPart } from './ReplacingPart';
import { atItem, usePackageItem, type PackageHost } from './usePackageItem';

export interface ReplaceDialogProps {
  item: DraftItem;
  packages: PackageHost;
  onReplaced: () => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Puts another package in the place of the one an item has. */
export function ReplaceDialog(props: ReplaceDialogProps): JSX.Element {
  const { item, packages, onReplaced, onClose, returnFocus } = props;
  const upload = usePackageItem({
    host: packages,
    has: item.content.kind,
    only: pageOf(item.content) ? 'scorm' : undefined,
    place: atItem(item),
    shown: shownId(item),
    onFound: packages.take,
    onAdded: onReplaced,
    onClose,
  });
  const { close, question, isIdle, isSaving } = usePackageClosing(upload, onClose);
  const isDone = upload.stage.kind === 'done';
  const closeLabel = upload.refused?.requiresReview ? ADD_COPY.reviewCourse : C.cancel;
  const button = (
    <Button variant={isDone ? 'primary' : 'tertiary'} onClick={close}>
      {isDone ? C.done : closeLabel}
    </Button>
  );
  return (
    <>
      <Dialog
        open
        dividers
        busy={isSaving}
        title={C.replace}
        onClose={close}
        returnFocus={returnFocus}
        actions={isIdle ? button : undefined}
      >
        <ReplacingPart upload={upload} lead={P.itemLead(item.title)} note={packages.note} />
      </Dialog>
      {question}
    </>
  );
}
