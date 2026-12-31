'use client';

import type { CreateVideoUploadBody, VideoUpload } from '@open-lms/contracts';
import { useEffect, useMemo, useRef } from 'react';
import type { CompletedUpload } from '../../../../_api/course-shape';
import type { StoredItem } from '../_package/send';
import { openUploads, startUpload, type Answer } from '../_upload/api';
import type { DeskState, UploadDesk } from '../_upload/desk';
import { isSamePlace, type VideoPlace } from '../_upload/place';
import { canBeFileOf, uploadOf } from '../_upload/same-file';
import { useDesk } from '../_upload/useDesk';
import { EDITOR_COPY, VIDEO_WORDS } from './editor-copy';
import type { PackageHost, Place } from './usePackageItem';

export interface VideoItemOptions {
  host: PackageHost;
  place: Place;
  /** The upload to go on with. No other file will do then. */
  only?: VideoUpload;
  /** The upload was thrown away while it was on its way. */
  onCancelled?: () => void;
  /** The place has an id of its own from here on. */
  onPlaced?: (id: string) => void;
  onAdded: (stored: StoredItem) => void;
  onClose: () => void;
}

export interface VideoItem {
  desk: UploadDesk;
  state: DeskState;
  /** What happens before the file is sent and who sees it then, as far as is known by now. */
  note: string | null;
  cancel: (uploadId: string) => Promise<void>;
  /** On closing: shows on the page what was left open here, or is no longer. */
  settle: () => void;
}

/** The place with its id. What was changed is saved first, which may be what gives it one. */
async function placeNow(options: VideoItemOptions): Promise<VideoPlace | null> {
  const { host, place, onPlaced, onClose } = options;
  const ready = await host.ready();
  if (!ready.ok) {
    onClose();
    ready.tell();
    return null;
  }
  const { courseId, saved } = ready;
  const id = place.idIn(saved) ?? '';
  if (saved) {
    host.take(saved);
    onPlaced?.(id);
  }
  return { courseId, ...(place.kind === 'module' ? { moduleId: id } : { itemId: id }) };
}

/** Goes on with the upload of this file that is open for the place already, or starts one. */
async function startIn(
  options: VideoItemOptions,
  body: CreateVideoUploadBody,
  file: File,
  before: readonly VideoUpload[],
): Promise<Answer<VideoUpload> | null> {
  const { only } = options;
  if (only && !(await canBeFileOf(file, only))) {
    return { ok: false, code: 'other_file' };
  }
  const place = await placeNow(options);
  if (!place) {
    return null;
  }
  // Asked now and not when the page was loaded: another tab or a closed dialog may have left one.
  const open = await openUploads(place.courseId);
  if (!open.ok) {
    // One may be open for this very file, and a second would send all of it again.
    return { ...open, canRetry: true };
  }
  // One that was sent from here and is not open any more may be a lesson already.
  const here = [...open.data.items, ...before].filter((one) => isSamePlace(one, place));
  const known = only ?? (await uploadOf(file, here));
  return known ? { ok: true, data: known } : startUpload(place, body);
}

async function takeIn({ host, onAdded }: VideoItemOptions, course: CompletedUpload): Promise<void> {
  if (course.uploaded) {
    host.take(course.uploaded.course);
    onAdded(course.uploaded);
    return;
  }
  const stored = await host.read(course.id);
  if (stored) {
    host.take(stored);
  }
}

/** Uploads a video into a place of the course, with the same desk as a course's own video. */
export function useVideoItem(options: VideoItemOptions): VideoItem {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const { isLive, note } = options.host;
  // The same one until that changes: a new one would tell the desk that the page read a draft again.
  const course = useMemo(
    () => (isLive === undefined ? undefined : { published: isLive }),
    [isLive],
  );
  const { desk, state } = useDesk(
    {
      start: (body, file, open) => startIn(latest.current, body, file, open),
      looksItself: true,
      words: VIDEO_WORDS,
    },
    options.only ? [options.only] : [],
    course,
  );
  const hasCancelled = useRef(false);
  const { stage } = state;
  useEffect(() => {
    if (stage.kind === 'done') {
      void takeIn(latest.current, stage.course);
    }
  }, [stage]);
  const cancel = async (uploadId: string) => {
    if (await desk.cancel(uploadId)) {
      hasCancelled.current = true;
      latest.current.onCancelled?.();
    }
  };
  const settle = () => {
    // One that was refused may be open still, or have ended with the place it was for.
    if (state.open.length > 0 || state.problem !== null || hasCancelled.current) {
      options.host.refresh();
    }
  };
  return { desk, state, note: state.live ? EDITOR_COPY.uploadLive : note, cancel, settle };
}
