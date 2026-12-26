import { z } from 'zod';
import { CourseKind } from './content.js';
import { CourseItem } from './modules.js';
import { pageOf, PageQuery } from './paging.js';

/** How long one is kept. The database has the same number, and a test holds them equal. */
export const REMOVED_ITEM_DAYS = 30;

/** An item that was taken out of a course, while it can still be brought back. */
export const RemovedItem = CourseItem.pick({ id: true, title: true }).extend({
  kind: CourseKind,
  /** Someone has opened it: what they did comes back with it. */
  started: z.boolean(),
  removedAt: z.iso.datetime(),
  /** From then on it does not come back. */
  keptUntil: z.iso.datetime(),
});
export type RemovedItem = z.infer<typeof RemovedItem>;

export const RemovedItemsQuery = PageQuery;
export type RemovedItemsQuery = z.infer<typeof RemovedItemsQuery>;

/** The one taken out last comes first. */
export const RemovedItemList = pageOf(RemovedItem);
export type RemovedItemList = z.infer<typeof RemovedItemList>;
