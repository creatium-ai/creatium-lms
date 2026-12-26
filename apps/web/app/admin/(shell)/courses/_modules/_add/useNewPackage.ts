'use client';

import type { PackageUpload } from '../../_package/usePackageUpload';
import { draftOf } from '../draft';
import { inModule, usePackageItem } from '../usePackageItem';
import type { AddDialogProps } from './AddDialog';

type NewPackageOptions = Pick<
  AddDialogProps,
  'draft' | 'module' | 'packages' | 'onInto' | 'onUploaded' | 'onClose'
>;

/** The upload of a package. Its module may have no id before it. */
export function useNewPackage(props: NewPackageOptions): PackageUpload {
  const { draft, module, packages, onInto, onUploaded, onClose } = props;
  return usePackageItem({
    host: packages,
    has: 'nothing',
    place: inModule(draft, module),
    onPlaced: onInto,
    onAdded: ({ itemId, itemIds = [itemId], course: stored }) => {
      const home = draftOf(stored).find(({ items }) => items.some(({ id }) => id === itemId));
      const item = home?.items.find(({ id }) => id === itemId);
      if (item && home) {
        onUploaded(item, home, itemIds.length);
      }
    },
    onClose,
  });
}
