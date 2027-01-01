'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CourseModules } from '../../../../../_api/course-shape';
import type { PackageReview } from '../../_library/package-pick/attach-copy';
import { reviewedTarget, type ReviewedPackageTarget } from '../../_library/package-pick/target';
import { calledIn, draftOf } from '../draft';
import { inModule, type Ready } from '../usePackageItem';
import type { NewFilesOptions } from './useNewFiles';

type Lessons = readonly { items: readonly { id: string | null }[] }[];

const idsOf = (modules: Lessons): Set<string | null> =>
  new Set(modules.flatMap(({ items }) => items.map(({ id }) => id)));

type Stored = Extract<Ready, { ok: true }>;

/** Where the package goes, once everything around it is stored. */
function placeIn({ draft, packages }: NewFilesOptions, ready: Stored, moduleId: string | null) {
  const { courseId, saved } = ready;
  const revision = (saved ?? ready).revision ?? null;
  const wasPublished = packages.isLive === true;
  const target = reviewedTarget({ stored: true, courseId, moduleId, revision, wasPublished });
  return target && { target, before: idsOf(saved?.modules ?? draft) };
}

/** Saves what is not saved yet. Null: the page says why there is no place for a package. */
async function placeFor(options: NewFilesOptions) {
  const { draft, module, packages, onInto, onClose } = options;
  const ready = await packages.ready();
  if (!ready.ok) {
    onClose();
    ready.tell();
    return null;
  }
  const id = inModule(draft, module).idIn(ready.saved);
  if (ready.saved) {
    packages.take(ready.saved);
    onInto(id ?? module.key);
  }
  return placeIn(options, ready, id);
}

/** The button that had focus is gone on the way to the choice, and on the way back. */
function useFocusWith(target: unknown, title: RefObject<HTMLElement | null>): void {
  const shown = useRef(target);
  useEffect(() => {
    if (shown.current !== target) {
      shown.current = target;
      title.current?.focus();
    }
  }, [target]);
}

/** Choosing a package that the library keeps, in place of an upload. */
export function useLibraryPackage(options: NewFilesOptions, title: RefObject<HTMLElement | null>) {
  const { packages, onUploaded, wentIn, onClose } = options;
  const [target, setTarget] = useState<ReviewedPackageTarget | null>(null);
  const [isBusy, setBusy] = useState(false);
  useFocusWith(target, title);
  const before = useRef<ReturnType<typeof idsOf>>(new Set());

  const open = async () => {
    setBusy(true);
    const place = await placeFor(options);
    setBusy(false);
    if (place) {
      before.current = place.before;
      setTarget(place.target);
    }
  };
  // The server refuses when anybody else changed the course, so whatever is new came with this.
  const onAttached = (stored: CourseModules) => {
    packages.take(stored);
    setTarget(null);
    const saved = draftOf(stored);
    const added = saved.flatMap((home) =>
      home.items.filter(({ id }) => !before.current.has(id)).map((item) => ({ item, home })),
    );
    const [first] = added;
    if (first) {
      onUploaded(first.item, calledIn(saved, first.home), added.length);
      wentIn(added.map(({ item }) => item.title));
    }
  };
  const onReview = async ({ modules, published }: PackageReview) => {
    const now = modules ?? (await packages.read(target?.courseId ?? ''));
    if (now) {
      packages.take(now);
      if (published) {
        packages.onPublished?.();
      }
    }
    onClose();
  };
  return { target, isBusy, setBusy, open, back: () => setTarget(null), onAttached, onReview };
}

export type LibraryPackage = ReturnType<typeof useLibraryPackage>;
