import 'server-only';
import {
  LibraryKind,
  LinkActivity,
  LinkOpening,
  MAX_TITLE_LENGTH,
  type AddLibraryItemBody,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiResult } from '../../../../_api/admin-call';
import {
  addLibraryItem,
  changeLibraryItem,
  fetchLibraryItem,
  type LibraryItem,
} from '../../../../_api/library';
import { failureOf, type Failure } from '../_actions/outcome';
import { changesOf, itemValuesOf } from './change/item-values';
import type { LinkedContent } from './copy';
import { checkItem, errorsOfPaths, type ItemErrors } from './item-form';
import { LIBRARY_PATH, MOST_NAMES } from './library-state';
import { toLibraryCard, type LibraryCard } from './load';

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
  targetId: Text,
  minutes: Text,
  seconds: Text,
  title: Text,
  description: Text,
  activity: LinkActivity.or(z.literal('page')),
  openIn: LinkOpening,
  mayRecord: z.boolean(),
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
  title: PageTitle.optional(),
  /** Sent with a new name: those it had for the sender, also in saves that got no answer. */
  was: z.array(PageTitle).max(MOST_NAMES).default([]),
  pageId: z.guid().optional(),
});
const WrittenPage = z.union([NewPage, ChangedPage]);
/** What the item has now: not always what was sent, after a try whose answer was lost. */
export interface KeptPage {
  id: string;
  title: string;
  pageId: string | null;
}
/** `renamed`: someone else gave it this name meanwhile, so that of the sender was not saved. */
export type KeepPageResult = ({ kind: 'kept' | 'renamed' } & KeptPage) | Failure;

const contentOf = (pageId: string) => ({ kind: 'page', pageId }) as const;

const asKept = ({ id, title, content }: LibraryItem): KeptPage => ({
  ...{ id, title, pageId: content.kind === 'page' ? content.pageId : null },
});

function resultOf(answer: ApiResult<LibraryItem>): KeepPageResult {
  if (!answer.ok) {
    return failureOf(answer);
  }
  revalidatePath(LIBRARY_PATH);
  return { kind: 'kept', ...asKept(answer.data) };
}

const addPage = ({ key, title, pageId }: z.infer<typeof NewPage>) =>
  addLibraryItem({
    key,
    title,
    description: null,
    content: contentOf(pageId),
    thumbnailUrl: null,
  });

type PageChange = Omit<z.infer<typeof ChangedPage>, 'was'>;

const changePage = ({ id, title, pageId }: PageChange, seenUpdatedAt?: string) =>
  changeLibraryItem(id, {
    ...(title === undefined ? {} : { title }),
    ...(pageId && { content: contentOf(pageId) }),
    ...(seenUpdatedAt && { seenUpdatedAt }),
  });

/** Gives a page a new name, unless someone else did so meanwhile. Its words are kept anyway. */
async function renamePage(
  { id, title, pageId }: PageChange & { title: string },
  was: readonly string[],
): Promise<KeepPageResult> {
  const now = await fetchLibraryItem(id);
  if (!now.ok) {
    return failureOf(now);
  }
  if ([title, ...was].includes(now.data.title)) {
    return resultOf(await changePage({ id, title, pageId }, now.data.updatedAt));
  }
  const words = pageId ? resultOf(await changePage({ id, pageId })) : asKept(now.data);
  return 'kind' in words && words.kind !== 'kept' ? words : { ...words, kind: 'renamed' };
}

async function sendPage(written: z.infer<typeof WrittenPage>): Promise<KeepPageResult> {
  if (written.id === null) {
    return resultOf(await addPage(written));
  }
  const { was, title, ...page } = written;
  return title === undefined
    ? resultOf(await changePage(page))
    : renamePage({ ...page, title }, was);
}

/** Keeps a page someone wrote as an item of the library. Its words are kept by themselves. */
export async function keepPage(input: unknown): Promise<KeepPageResult> {
  const written = WrittenPage.safeParse(input);
  return written.success ? sendPage(written.data) : { kind: 'failed', requestId: null };
}

/** Added only when the item has what was sent: an earlier try may have been changed since. */
function addedAs(item: LibraryItem, sent: AddLibraryItemBody): AddItemResult {
  const { title, description = null, content } = sent;
  const asSent = itemValuesOf({ title, description, content: content as LinkedContent });
  const card = toLibraryCard(item);
  if (card.content) {
    const edit = changesOf({ ...card, content: card.content }, asSent);
    return edit.ok && edit.body === null
      ? { kind: 'added', title: card.title }
      : { kind: 'moved', latest: card };
  }
  // Turned into a page or a tool meanwhile, which this form cannot change.
  return { kind: 'failed', requestId: null };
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
  const answer = await addLibraryItem({ ...checked.body, key: values.data.key });
  if (answer.ok) {
    revalidatePath(LIBRARY_PATH);
    return addedAs(answer.data, checked.body);
  }
  return answer.kind === 'invalid'
    ? { kind: 'invalid', errors: errorsOfPaths(answer.paths, values.data.kind) }
    : failureOf(answer);
}
