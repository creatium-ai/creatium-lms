import 'server-only';
import { LibraryKind, LinkActivity, LinkOpening, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  addLibraryItem,
  changeLibraryItem,
  fetchLibraryItem,
  type LibraryItem,
} from '../../../../_api/library';
import { failureOf, goneFile, type Failure } from '../_actions/outcome';
import { checkItem, errorsOfPaths, type ItemErrors, type ItemValues } from './item-form';
import { LIBRARY_PATH } from './library-state';
import { toLibraryCard, type LibraryCard } from './load';
import { isSaid, saveOver } from './own-words';
import { MOST_TRIES } from './tries';

export type AddItemResult =
  | { kind: 'added'; title: string }
  | { kind: 'invalid'; errors: ItemErrors }
  /** It is there since an earlier try, and somebody else has changed it. */
  | { kind: 'moved'; latest: LibraryCard }
  | Failure;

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
  skillIds: z.tuple([]).optional(),
  key: z.guid().optional(),
});

const PageTitle = z.string().max(MAX_TITLE_LENGTH);
const NewPage = z.strictObject({
  id: z.null(),
  key: z.guid().optional(),
  title: PageTitle,
  pageId: z.guid(),
});
/** Only what was changed of it: the rest may be newer in the library than on the screen. */
const ChangedPage = z.strictObject({
  id: z.guid(),
  /** With a change that saves over an earlier try: what that try added, as it was read. */
  seenUpdatedAt: z.iso.datetime().optional(),
  title: PageTitle.optional(),
  pageId: z.guid().optional(),
});
const WrittenPage = z.union([NewPage, ChangedPage]);
/** What the item has now: not always what was sent, after a try whose answer was lost. */
export interface KeptPage {
  id: string;
  title: string;
  pageId: string | null;
  updatedAt: string;
}
/** `stale`: a change of what was seen was refused, and this is what the library has now. */
export type KeepPageResult = ({ kind: 'kept' | 'stale' } & KeptPage) | Failure;

const contentOf = (pageId: string) => ({ kind: 'page', pageId }) as const;

function sendPage(written: z.infer<typeof WrittenPage>) {
  if (written.id === null) {
    const { key, title, pageId } = written;
    return addLibraryItem({
      key,
      title,
      description: null,
      content: contentOf(pageId),
      thumbnailUrl: null,
    });
  }
  const { id, pageId, ...title } = written;
  return changeLibraryItem(id, { ...title, ...(pageId && { content: contentOf(pageId) }) });
}

function keptAs(kind: 'kept' | 'stale', { id, title, content, updatedAt }: LibraryItem) {
  const pageId = content.kind === 'page' ? content.pageId : null;
  return { kind, id, title, pageId, updatedAt };
}

async function refusedPage(id: string, refusal: Failure): Promise<KeepPageResult> {
  const now = await fetchLibraryItem(id);
  return now.ok ? keptAs('stale', now.data) : refusal;
}

/** Keeps a page someone wrote as an item of the library. Its words are kept by themselves. */
export async function keepPage(input: unknown): Promise<KeepPageResult> {
  const written = WrittenPage.safeParse(input);
  if (!written.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await sendPage(written.data);
  if (!answer.ok) {
    const { id } = written.data;
    const isRefused = id !== null && answer.kind === 'conflict';
    return isRefused ? refusedPage(id, failureOf(answer)) : failureOf(answer);
  }
  revalidatePath(LIBRARY_PATH);
  return keptAs('kept', answer.data);
}

/** Forms that the page sent under the same key before this one. */
const Earlier = z.array(Values).max(MOST_TRIES).default([]);

/** The item is there: from this request, or from an earlier one, which writes nothing again. */
async function addedAs(
  item: LibraryItem,
  values: ItemValues,
  earlier: readonly ItemValues[],
): Promise<AddItemResult> {
  const card = toLibraryCard(item);
  if (!card.content) {
    // Turned into a page or a tool meanwhile, which this form cannot change.
    return { kind: 'failed', requestId: null };
  }
  const there = { ...card, content: card.content };
  if (isSaid(there, values)) {
    return { kind: 'added', title: card.title };
  }
  // As this page sent it before: only the words here were changed since.
  return earlier.some((said) => isSaid(there, said))
    ? saveOver(there, values)
    : { kind: 'moved', latest: card };
}

/** Adds an item to the library from the form. */
export async function addItem(input: unknown, before?: unknown): Promise<AddItemResult> {
  const values = Values.safeParse(input);
  const earlier = Earlier.safeParse(before);
  if (!values.success || !earlier.success) {
    return { kind: 'failed', requestId: null };
  }
  const checked = checkItem(values.data);
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const answer = await addLibraryItem({ ...checked.body, key: values.data.key });
  if (answer.ok) {
    revalidatePath(LIBRARY_PATH);
    return addedAs(answer.data, values.data, earlier.data);
  }
  if (goneFile(answer) !== undefined) {
    return { kind: 'file_gone', title: null };
  }
  return answer.kind === 'invalid'
    ? { kind: 'invalid', errors: errorsOfPaths(answer.paths, values.data.kind) }
    : failureOf(answer);
}
