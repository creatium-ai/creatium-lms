'use client';

import type { AttemptProgress, LinkOpening } from '@open-lms/contracts';
import { useCallback } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import type { ClientResult } from '../_client/learner-api';
import { useCalls } from './calls';
import type { Refusal } from './midway';
import { needsOrderCheck, placeOf, playableOf, withAttemptAt } from './outline-model';
import type { LivePlayable, Playable } from './use-course';
import { useLive, type Live } from './use-live';

const NOT_FOUND = 'not_found';
const GONE = 'item_not_found';
const LOCKED = 'opens_after';

const stateOf = (outline: MyOutline): string =>
  JSON.stringify([
    outline.state,
    outline.modules.map(({ id, items }) => [
      id,
      items.map((lesson) => [
        lesson.id,
        lesson.state,
        'opensAfter' in lesson ? lesson.opensAfter : null,
      ]),
    ]),
  ]);

/** A course made of modules on screen, with how far the learner is in each item. */
export function useOutline(source: MyOutline): Live<MyOutline> {
  const { courseId } = source;
  const { readOutline } = useCalls();
  const read = useCallback(() => readOutline(courseId), [readOutline, courseId]);
  return useLive(source, read, stateOf);
}

function itemOf(result: ClientResult<MyOutline>, itemId: string): ClientResult<Playable> {
  if (!result.ok) {
    return result;
  }
  const place = placeOf(result.data, itemId);
  return place === null
    ? { ok: false, failure: { code: NOT_FOUND, status: 404, requestId: null } }
    : { ok: true, data: { ...playableOf(result.data, place.item), outline: result.data } };
}

/** One item of it, for a player: what the server says of the item goes into the outline too. */
export function useItem(live: Live<MyOutline>, item: MyItem): LivePlayable {
  const { now, change, launched, refresh, fail } = live;
  const { courseId } = now;
  const { launchItem, readOutline, coverOf } = useCalls();
  const itemId = item.id;
  // Package verdicts arrive with a fresh outline, including changes during review.
  const checkOrder = item.state !== 'completed' && needsOrderCheck(now);
  const launch = useCallback(
    async (openIn?: LinkOpening) => launched(await launchItem(courseId, itemId, openIn)),
    [launchItem, courseId, itemId, launched],
  );
  const read = useCallback(
    async () => itemOf(await readOutline(courseId), itemId),
    [readOutline, courseId, itemId],
  );
  const took = useCallback(
    (attempt: AttemptProgress, answer?: MyOutline) => {
      change((outline) => answer ?? withAttemptAt(outline, itemId, attempt));
      if (!answer && attempt.completedAt && checkOrder) {
        void refresh();
      }
    },
    [change, itemId, checkOrder, refresh],
  );
  const failed = useCallback(
    (failure: Refusal) => {
      // The order was set, or changed, while this page stood open: read what is locked now.
      if (failure.code === LOCKED) {
        void refresh();
        return;
      }
      fail(failure.code === NOT_FOUND ? { ...failure, code: GONE } : failure);
    },
    [fail, refresh],
  );
  const at = `${courseId}/items/${itemId}`;
  const picture = coverOf({ ...now, id: courseId });
  return { course: playableOf(now, item), picture, at, launch, read, took, refresh, fail: failed };
}
