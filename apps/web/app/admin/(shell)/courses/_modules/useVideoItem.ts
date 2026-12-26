'use client';

import type { CreateVideoUploadBody, VideoUpload } from '@open-lms/contracts';
import { useEffect, useRef } from 'react';
import type { CompletedUpload } from '../../../../_api/course-shape';
import type { StoredItem } from '../_package/send';
import { openUploads, startUpload, type Answer } from '../_upload/api';
import type { DeskState, UploadDesk } from '../_upload/desk';
import { isSamePlace, type VideoPlace } from '../_upload/place';
import { uploadOf } from '../_upload/same-file';
import { useDesk } from '../_upload/useDesk';
import { VIDEO_WORDS } from './editor-copy';
import type { PackageHost, Place } from './usePackageItem';

export interface VideoItemOptions {
  host: PackageHost;
  place: Place;
  /** The upload to go on with. No other file will do then. */
  only?: VideoUpload;
  /** The place has an id of its own from here on. */
  onPlaced?: (id: string) => void;
  onAdded: (stored: StoredItem) => void;
  onClose: () => void;
}

export interface VideoItem {
  desk: UploadDesk;
  state: DeskState;
  /** Shows on the page what was left open here. */
  refresh: () => void;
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
): Promise<Answer<VideoUpload> | null> {
  const { only } = options;
  if (only && !uploadOf(file, [only])) {
    return { ok: false, code: 'other_file' };
  }
  const place = await placeNow(options);
  if (!place) {
    return null;
  }
  // Asked now and not when the page was loaded: another tab or a closed dialog may have left one.
  const open = await openUploads(place.courseId);
  const known = open.ok
    ? uploadOf(
        file,
        open.data.items.filter((one) =>
          only ? one.uploadId === only.uploadId : isSamePlace(one, place),
        ),
      )
    : null;
  if (known) {
    return { ok: true, data: known };
  }
  if (only) {
    return open.ok ? { ok: false, code: 'not_found' } : open;
  }
  return startUpload(place, body);
}

async function settle({ host, onAdded }: VideoItemOptions, course: CompletedUpload): Promise<void> {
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
  const { desk, state } = useDesk(
    { start: (body, file) => startIn(latest.current, body, file), words: VIDEO_WORDS },
    [],
  );
  const { stage } = state;
  useEffect(() => {
    if (stage.kind === 'done') {
      void settle(latest.current, stage.course);
    }
  }, [stage]);
  return { desk, state, refresh: options.host.refresh };
}
