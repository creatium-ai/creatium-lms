'use client';

import { useRef } from 'react';
import type { CourseModules } from '../../../../_api/course-shape';
import { foundIn, type Found } from '../_package/found';
import type { PackageUse } from '../_package/run';
import type { StoredItem } from '../_package/send';
import { useReplacing } from '../_package/useReplacing';
import type { Draft, DraftItem, DraftModule } from './draft';

/** Whether a file can go in now. A module or an item has to be stored before one can. */
export type Ready =
  /** `saved`: what is stored now. Null when nothing had to be saved. */
  | { ok: true; courseId: string; saved: CourseModules | null }
  /** `tell` puts the reason on the page, once the dialog over it is gone. */
  | { ok: false; tell: () => void };

/** What the page around the modules does for an upload. */
export interface PackageHost {
  /** What happens before the file is sent and who sees it then, said before it is chosen. */
  note: string | null;
  ready: () => Promise<Ready>;
  /** Shows what is stored now. Nothing was changed here since it was saved. */
  take: (stored: CourseModules) => void;
  read: (courseId: string) => Promise<CourseModules | null>;
}

export interface Place {
  kind: 'module' | 'item';
  idIn: (saved: CourseModules | null) => string | null;
}

interface Options {
  host: PackageHost;
  has: PackageUse['has'];
  place: Place;
  /** The id of the package an item has, null for none. Left out when that is not known. */
  shown?: string | null;
  only?: PackageUse['only'];
  /** The place has an id of its own from here on. */
  onPlaced?: (id: string, saved: CourseModules) => void;
  onAdded: (stored: StoredItem) => void;
  onClose: () => void;
}

/** What the item has now. The page behind shows it, too, unless the item is gone. */
async function lookAt(host: PackageHost, courseId: string, place: Place): Promise<Found> {
  const stored = await host.read(courseId);
  const found = foundIn(stored, 'item', place.idIn(stored) ?? '');
  if (stored && found.kind === 'now') {
    host.take(stored);
  }
  return found;
}

/** Uploads a package into a place of the course, after saving what was changed. */
export function usePackageItem(options: Options) {
  const { host, has, place, shown, only, onPlaced, onAdded, onClose } = options;
  const course = useRef('');
  const use: PackageUse = {
    has,
    only,
    into: place.kind,
    target: async () => {
      const ready = await host.ready();
      if (!ready.ok) {
        onClose();
        ready.tell();
        return null;
      }
      const { courseId, saved } = ready;
      const id = place.idIn(saved) ?? '';
      course.current = courseId;
      if (saved) {
        host.take(saved);
        onPlaced?.(id, saved);
      }
      return { courseId, place: { kind: place.kind, id } };
    },
    onStored: (stored) => {
      host.take(stored.course);
      onAdded(stored);
    },
    onLost: async (signal) => {
      const stored = await host.read(course.current);
      if (stored && !signal.aborted) {
        host.take(stored);
      }
    },
  };
  const look = () => lookAt(host, course.current, place);
  return useReplacing(use, { shown, look });
}

/** A module has the same place in the list before and after a save. */
export const inModule = (draft: Draft, module: DraftModule): Place => {
  const at = draft.findIndex(({ key }) => key === module.key);
  return { kind: 'module', idIn: (saved) => (saved ? saved.modules[at]?.id : module.id) ?? null };
};

/** The same for an item, which may have no id before the save. */
export const inPlaceOf = (draft: Draft, item: DraftItem): Place => {
  const at = draft.findIndex(({ items }) => items.includes(item));
  const index = draft[at]?.items.indexOf(item) ?? -1;
  return {
    kind: 'item',
    idIn: (saved) => (saved ? saved.modules[at]?.items[index]?.id : item.id) ?? null,
  };
};

export const atItem = ({ id }: DraftItem): Place => ({ kind: 'item', idIn: () => id });
