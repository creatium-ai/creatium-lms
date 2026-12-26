'use client';

import type { StoredItem } from '../../_package/send';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { draftOf, type Draft, type DraftItem, type DraftModule } from '../draft';
import { usePackageClosing } from '../PackagePart';
import { inModule, usePackageItem, type PackageHost } from '../usePackageItem';
import { useVideoItem, type VideoItem } from '../useVideoItem';
import { useVideoClosing } from '../VideoPart';

export interface NewFilesOptions {
  draft: Draft;
  /** The module it goes to, which may have no id before an upload. */
  module: DraftModule;
  packages: PackageHost;
  /** Another module was chosen, or this one got its id. */
  onInto: (moduleKey: string) => void;
  /** A file was uploaded, and is stored as this item, or as so many of which this is the first. */
  onUploaded: (item: DraftItem, module: DraftModule, count: number) => void;
  onClose: () => void;
}

export interface NewFiles {
  upload: PackageUpload;
  video: VideoItem;
  closing: {
    ofPackage: ReturnType<typeof usePackageClosing>;
    ofVideo: ReturnType<typeof useVideoClosing>;
  };
}

/** The uploads of a new lesson, a package or a video, and what closing the dialog does to them. */
export function useNewFiles(options: NewFilesOptions): NewFiles {
  const { draft, module, packages, onInto, onUploaded, onClose } = options;
  const shared = {
    host: packages,
    place: inModule(draft, module),
    onPlaced: onInto,
    onAdded: ({ itemId, itemIds = [itemId], course: stored }: StoredItem) => {
      const home = draftOf(stored).find(({ items }) => items.some(({ id }) => id === itemId));
      const item = home?.items.find(({ id }) => id === itemId);
      if (item && home) {
        onUploaded(item, home, itemIds.length);
      }
    },
    onClose,
  };
  const upload = usePackageItem({ ...shared, has: 'nothing' });
  const video = useVideoItem(shared);
  const ofPackage = usePackageClosing(upload, onClose);
  const ofVideo = useVideoClosing(video, onClose);
  return { upload, video, closing: { ofPackage, ofVideo } };
}
