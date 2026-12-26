import { z } from 'zod';
import { Title } from './courses/course.js';
import { AddPageBody, LessonPage, SavePageBody } from './courses/page.js';

/** Identifies one wiki. The signed-in person supplies neither a company nor a role. */
export const WikiScope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('course'), courseId: z.guid() }),
  z.strictObject({ kind: z.literal('team'), teamId: z.guid() }),
]);
export type WikiScope = z.infer<typeof WikiScope>;

/** Only current members qualify, even if a former member's id is still on the list. */
export const WikiSettings = z.strictObject({
  version: z.int().nonnegative(),
  enabled: z.boolean(),
  editors: z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('everyone') }),
    z.strictObject({
      mode: z.literal('selected'),
      userIds: z.array(z.guid().toLowerCase()).transform((ids) => [...new Set(ids)]),
    }),
  ]),
});
export type WikiSettings = z.infer<typeof WikiSettings>;

/** A missing settings row gives no access, including when a new course is created. */
export const initialWikiSettings = (): WikiSettings => ({
  version: 0,
  enabled: false,
  editors: { mode: 'selected', userIds: [] },
});

const Revision = LessonPage.shape.revision;

/** An entry in history. A former member is shown without their name or account details. */
export const WikiRevision = z.strictObject({
  revision: Revision,
  title: Title,
  editedAt: z.iso.datetime(),
  editedBy: z.string().trim().min(1).nullable(),
});
export type WikiRevision = z.infer<typeof WikiRevision>;

export const WikiPage = WikiRevision.extend({
  id: LessonPage.shape.id,
  doc: LessonPage.shape.doc,
  deleted: z.boolean(),
});
export type WikiPage = z.infer<typeof WikiPage>;

export const AddWikiPageBody = AddPageBody.extend({ title: Title });
export type AddWikiPageBody = z.infer<typeof AddWikiPageBody>;

export const SaveWikiPageBody = SavePageBody.extend({ title: Title });
export type SaveWikiPageBody = z.infer<typeof SaveWikiPageBody>;

/** State changes also advance the revision, so an editor open before deletion cannot overwrite it. */
export const ChangeWikiPageBody = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('delete'), revision: Revision }),
  z.strictObject({ action: z.literal('recover'), revision: Revision }),
  z
    .strictObject({ action: z.literal('restore'), revision: Revision, fromRevision: Revision })
    .refine((body) => body.fromRevision < body.revision, 'Choose an earlier version'),
]);
export type ChangeWikiPageBody = z.infer<typeof ChangeWikiPageBody>;

/**
 * After access checks, append this as a new revision with the restoring person's name and time.
 * Nothing in history is rewritten. A stale preview or another page's version cannot be restored.
 */
export function restoredWikiRevision(
  change: Extract<ChangeWikiPageBody, { action: 'restore' }>,
  current: WikiPage,
  earlier: WikiPage,
): Pick<WikiPage, 'id' | 'revision' | 'title' | 'doc'> | null {
  if (
    current.deleted ||
    current.revision !== change.revision ||
    current.id !== earlier.id ||
    earlier.deleted ||
    earlier.revision !== change.fromRevision ||
    earlier.revision >= current.revision
  ) {
    return null;
  }
  return {
    id: current.id,
    revision: current.revision + 1,
    title: earlier.title,
    doc: earlier.doc,
  };
}

/**
 * Keep a rejected edit on the writer's device. Saving a copy uses the create route and never
 * retries against the newer revision. The database must check the revision atomically on save.
 */
export function wikiEditConflict(
  draft: SaveWikiPageBody,
  current: Pick<WikiPage, 'revision' | 'deleted'>,
): AddWikiPageBody | null {
  if (current.revision === draft.revision && !current.deleted) {
    return null;
  }
  return { title: draft.title, doc: draft.doc };
}
