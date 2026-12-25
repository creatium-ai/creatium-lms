import 'server-only';
import { LibraryItemParams, UpdateLibraryItemBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { changeLibraryItem, setLibraryItemArchived } from '../../../../../_api/library';
import { failureOf, type Failure } from '../../_actions/outcome';
import { errorsOfPaths, type ItemErrors } from '../item-form';
import { LIBRARY_PATH } from '../library-state';

export type ChangeItemResult =
  { kind: 'changed'; title: string } | { kind: 'invalid'; errors: ItemErrors } | Failure;
export type ArchiveItemResult = { kind: 'done' } | Failure;

// A server action can be called with anything, so what arrives is read like any other input.
const Id = LibraryItemParams.shape.libraryItemId;
const Change = z.object({ id: Id, body: UpdateLibraryItemBody });
const PutAway = z.object({ id: Id, archived: z.boolean() });
const UNREADABLE = { kind: 'failed', requestId: null } as const;

/** Changes an item of the library. Courses that have it keep the copy they took. */
export async function changeItem(id: unknown, body: unknown): Promise<ChangeItemResult> {
  const asked = Change.safeParse({ id, body });
  if (!asked.success) {
    return UNREADABLE;
  }
  const { data } = asked;
  const answer = await changeLibraryItem(data.id, data.body);
  if (answer.ok) {
    revalidatePath(LIBRARY_PATH);
    return { kind: 'changed', title: answer.data.title };
  }
  if (answer.kind === 'conflict') {
    // So that the item opened again is the item as it now is.
    revalidatePath(LIBRARY_PATH);
  }
  const kind = data.body.content?.kind ?? 'link';
  // A page is not changed by this form, so nothing in it has a field to show an error at.
  return answer.kind === 'invalid' && kind !== 'page'
    ? { kind: 'invalid', errors: errorsOfPaths(answer.paths, kind) }
    : failureOf(answer);
}

/** Puts an item away, or offers it again. */
export async function archiveItem(id: unknown, archived: unknown): Promise<ArchiveItemResult> {
  const asked = PutAway.safeParse({ id, archived });
  if (!asked.success) {
    return UNREADABLE;
  }
  const answer = await setLibraryItemArchived(asked.data.id, asked.data.archived);
  if (!answer.ok) {
    return failureOf(answer);
  }
  revalidatePath(LIBRARY_PATH);
  return { kind: 'done' };
}
