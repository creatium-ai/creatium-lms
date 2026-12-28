'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { shownId } from '../_package/found';
import type { PackageAsk } from '../_write/packing';
import { WRITE_COPY as W } from '../_write/write-copy';
import { isPackage, type Draft, type DraftItem } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { usePackageClosing } from './PackagePart';
import { ReplacingPart } from './ReplacingPart';
import type { Editor } from './useEditor';
import { inPlaceOf, usePackageItem, type PackageHost } from './usePackageItem';

interface PackInPageProps extends PackageAsk {
  draft: Draft;
  item: DraftItem;
  editor: Editor;
  packages: PackageHost;
}

/** The host of an upload that says it here, too, when there is no place for the package. */
const telling = (packages: PackageHost, onRefused: () => void): PackageHost => ({
  ...packages,
  ready: async () => {
    const ready = await packages.ready();
    if (!ready.ok) {
      onRefused();
    }
    return ready;
  },
});

/** The package it plays once it is saved. One that was taken out of the page goes with the save. */
function shownIn(item: DraftItem): string | null | undefined {
  const id = shownId(item);
  return id === undefined || isPackage(item.content) ? id : null;
}

function useUpload(props: PackInPageProps) {
  const { draft, item, editor, packages, onAdded, onRefused, onClose } = props;
  return usePackageItem({
    host: telling(packages, onRefused),
    has: item.content.kind,
    only: 'scorm',
    place: inPlaceOf(draft, item),
    shown: shownIn(item),
    onPlaced: (id, saved) => {
      const home = saved.modules.find(({ items }) => items.some((one) => one.id === id));
      if (home) {
        editor.writeOn(home.id, id);
      }
    },
    onAdded,
    onClose,
  });
}

/** Uploads a package to the lesson that is being written, over its page. */
export function PackInPage(props: PackInPageProps): JSX.Element {
  const { packages, onClose } = props;
  const upload = useUpload(props);
  const { close, question, isIdle, isSaving } = usePackageClosing(upload, onClose);
  const isDone = upload.stage.kind === 'done';
  const button = (
    <Button variant={isDone ? 'primary' : 'tertiary'} onClick={close}>
      {isDone ? C.done : C.cancel}
    </Button>
  );
  return (
    <>
      <Dialog
        open
        dividers
        busy={isSaving}
        title={W.package}
        onClose={close}
        actions={isIdle ? button : undefined}
      >
        <ReplacingPart
          upload={upload}
          lead={W.packageLead}
          note={packages.note}
          hint={W.packageHint}
        />
      </Dialog>
      {question}
    </>
  );
}
