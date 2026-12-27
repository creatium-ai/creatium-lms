import 'server-only';
import { LibraryKind, LinkActivity, LinkOpening, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { addLibraryItem, changeLibraryItem } from '../../../../_api/library';
import { failureOf, goneFile, type Failure } from '../_actions/outcome';
import { checkItem, errorsOfPaths, type ItemErrors } from './item-form';
import { LIBRARY_PATH } from './library-state';

export type AddItemResult =
  { kind: 'added'; title: string } | { kind: 'invalid'; errors: ItemErrors } | Failure;

const Text = z.string().max(20_000);
// A server action can be called with anything, so what arrives is read like any other input.
const Values = z.strictObject({
  kind: LibraryKind.exclude(['page', 'lti']),
  url: Text,
  // A form that was opened before files could be added sends none.
  fileId: Text.default(''),
  targetId: Text,
  minutes: Text,
  seconds: Text,
  title: Text,
  description: Text,
  activity: LinkActivity.or(z.literal('page')),
  openIn: LinkOpening,
  mayRecord: z.boolean(),
});

const PageTitle = z.string().max(MAX_TITLE_LENGTH);
const NewPage = z.strictObject({ id: z.null(), title: PageTitle, pageId: z.guid() });
/** Only what was changed of it: the rest may be newer in the library than on the screen. */
const ChangedPage = z.strictObject({
  id: z.guid(),
  title: PageTitle.optional(),
  pageId: z.guid().optional(),
});
const WrittenPage = z.union([NewPage, ChangedPage]);
export type KeepPageResult = { kind: 'kept'; id: string } | Failure;

const contentOf = (pageId: string) => ({ kind: 'page', pageId }) as const;

function sendPage(written: z.infer<typeof WrittenPage>) {
  if (written.id === null) {
    const { title, pageId } = written;
    return addLibraryItem({
      title,
      description: null,
      content: contentOf(pageId),
      thumbnailUrl: null,
    });
  }
  const { id, pageId, ...title } = written;
  return changeLibraryItem(id, { ...title, ...(pageId && { content: contentOf(pageId) }) });
}

/** Keeps a page someone wrote as an item of the library. Its words are kept by themselves. */
export async function keepPage(input: unknown): Promise<KeepPageResult> {
  const written = WrittenPage.safeParse(input);
  if (!written.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await sendPage(written.data);
  if (!answer.ok) {
    return failureOf(answer);
  }
  revalidatePath(LIBRARY_PATH);
  return { kind: 'kept', id: answer.data.id };
}

/** Adds an item to the library from the form. */
export async function addItem(input: unknown): Promise<AddItemResult> {
  const values = Values.safeParse(input);
  if (!values.success) {
    return { kind: 'failed', requestId: null };
  }
  const checked = checkItem(values.data);
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const answer = await addLibraryItem(checked.body);
  if (answer.ok) {
    revalidatePath(LIBRARY_PATH);
    return { kind: 'added', title: answer.data.title };
  }
  if (goneFile(answer) !== undefined) {
    return { kind: 'file_gone', title: null };
  }
  return answer.kind === 'invalid'
    ? { kind: 'invalid', errors: errorsOfPaths(answer.paths, values.data.kind) }
    : failureOf(answer);
}
