'use client';

import { useRef } from 'react';
import type { CourseModules } from '../../../../_api/course-shape';
import { foundIn, itemWith, shownId, type Found } from '../_package/found';
import type { PackageUse } from '../_package/run';
import type { StoredItem } from '../_package/send';
import { useReplacing } from '../_package/useReplacing';
import type { Draft, DraftItem, DraftModule } from './draft';

/** Whether a file can go in now. A module or an item has to be stored before one can. */
export type Ready =
  /** `saved`: what is stored now. Null when nothing had to be saved. */
  | { ok: true; courseId: string; saved: CourseModules | null; revision?: number }
  /** `tell` puts the reason on the page, once the dialog over it is gone. */
  | { ok: false; tell: () => void };

/** What the page around the modules does for an upload, of a package or of a video. */
export interface PackageHost {
  /** The course it goes to, where there is one yet. */
  courseId?: string | null;
  /** What happens before the file is sent and who sees it then, said before it is chosen. */
  note: string | null;
  /** No learner sees what is saved, so "Done" on a new page saves the course too. */
  isDraft?: boolean;
  /** Whether the page says that learners get a file at once. A video asks when that has changed. */
  isLive?: boolean;
  onPublished?: () => void;
  ready: () => Promise<Ready>;
  /** Shows what is stored now. Nothing was changed here since it was saved. */
  take: (stored: CourseModules) => void;
  read: (courseId: string) => Promise<CourseModules | null>;
  /** Shows what is there now besides the modules: a video left half sent is on the page. */
  refresh: () => void;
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
  /** Hears what a look found, to show it behind the dialog. Not called when the item is gone. */
  onFound?: (stored: CourseModules) => void;
  onAdded: (stored: StoredItem) => void;
  onClose: () => void;
}

/** What the item has now. */
async function lookAt({ host, place, onFound }: Options, courseId: string): Promise<Found> {
  const stored = await host.read(courseId);
  const found = foundIn(stored, 'item', place.idIn(stored) ?? '');
  if (stored && found.kind === 'now') {
    onFound?.(stored);
  }
  return found;
}

function packageTarget(
  { courseId, saved, revision }: Extract<Ready, { ok: true }>,
  place: Place['kind'],
  id: string,
  wasPublished: boolean,
) {
  const target = { courseId, place: { kind: place, id }, seen: shownId(itemWith(saved, id)) };
  return place === 'module'
    ? { ...target, revision: saved?.revision ?? revision, wasPublished }
    : target;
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
      // One that the save has just made is known from here on.
      return packageTarget(ready, place.kind, id, host.isLive === true);
    },
    onPublished: host.onPublished,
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
  const look = () => lookAt(options, course.current);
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
    idIn: (saved) => item.id ?? saved?.modules[at]?.items[index]?.id ?? null,
  };
};

export const atItem = ({ id }: DraftItem): Place => ({ kind: 'item', idIn: () => id });
