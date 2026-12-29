import { newId } from '../../../../_ui/new-id';
import type { Renamed, Written } from '../_write/useWriting';
import { keepPageAction } from './actions';
import type { KeepPageResult, KeptPage } from './add-item';
import { movedPageText } from './copy';
import { MOST_NAMES } from './library-state';

/** The page that is open to be written: a new one, or one of the library. */
export interface OpenPage {
  id: string | null;
  title: string;
  pageId: string | null;
}

interface About {
  id: string | null;
  key?: string;
  seenUpdatedAt?: string;
  previousPageId?: string | null;
  was?: string[];
}
type Sent = About & Partial<Written>;
const send = (item: Sent): Promise<KeepPageResult> =>
  keepPageAction(item).catch((): KeepPageResult => ({ kind: 'unreachable' }));

/** What the library has of the page. Null: nothing yet, or nobody knows after a lost answer. */
type InLibrary = Record<'title' | 'pageId', string | null>;

const isRead = (result: KeepPageResult): result is Extract<KeepPageResult, KeptPage> =>
  result.kind === 'kept' || result.kind === 'stale' || result.kind === 'renamed';
const isRenamed = ({ title }: Partial<Written>, kept: KeptPage): boolean =>
  title !== undefined && title.trim() !== kept.title;
const isOtherPage = ({ pageId }: Partial<Written>, kept: KeptPage): boolean =>
  pageId !== undefined && pageId !== kept.pageId;

/** What the writer is told of a change by somebody else. Null: that there is none any more. */
export interface Told {
  /** Words that go with "Done", which puts what is written here in place of the change. */
  onMoved: (said: string | null) => void;
  /** Only the name is another one, so the writer can choose. */
  onRenamed: (renamed: Renamed | null) => void;
}

/** Sends one after the other: a second new one before the first answer would add it twice. */
export class Keeper {
  private last = Promise.resolve();
  private inLibrary: InLibrary;
  /** The page the writer can replace, even after a lost reply or a title-only save. */
  private previousPageId: string | null;
  /** Of a new page: the same for every try to add it, so it is added once. */
  private readonly key = newId();
  /** Only edits that the library has not yet acknowledged. */
  private readonly typed = new Set<keyof Written>();
  /** Somebody else's change is on screen. Nothing is sent until "Done" is chosen under it. */
  private isHeld = false;
  /** What each try of a new page said. Any of them may be what the library has. */
  private readonly tries: Partial<Written>[] = [];
  /** The version an automatic retry or a confirmed overwrite may replace. */
  private seenUpdatedAt?: string;

  /** What it was called for the writer. Any other name in the library is that of someone else. */
  private names: string[];

  constructor(
    private now: OpenPage,
    private readonly told: Told,
  ) {
    this.inLibrary = { title: now.title, pageId: now.pageId };
    this.previousPageId = now.pageId;
    this.names = [now.title];
  }

  /** As the library has it, or as written here while that is not known. */
  get title(): string {
    return this.inLibrary.title ?? this.now.title;
  }

  write(written: Partial<Written>): void {
    for (const field of ['title', 'pageId'] as const) {
      if (written[field] !== undefined && written[field] !== this.now[field]) {
        this.typed.add(field);
      }
    }
    this.now = { ...this.now, ...written };
    this.last = this.last.then(() => this.send());
  }

  /** The writer has seen the name that someone else gave it, and chose this one or their own. */
  private settle(theirs: string, chosen = this.now.title): void {
    this.names = [theirs];
    this.inLibrary = { ...this.inLibrary, title: theirs };
    this.told.onRenamed(null);
    this.write({ title: chosen });
  }

  /** True once the library has it as it is. Asks again when the last call did not get through. */
  async finish(): Promise<boolean> {
    if (this.isHeld) {
      this.isHeld = false;
      this.told.onMoved(null);
    }
    await this.last;
    await this.send();
    return !this.isHeld && this.changes() === null;
  }

  /** Only what was changed here, so it undoes nothing another person changed meanwhile. */
  private changes(): Partial<Written> | null {
    const { title, pageId } = this.now;
    const isTitle = this.typed.has('title') && title !== this.inLibrary.title;
    const isPage = this.typed.has('pageId') && pageId !== this.inLibrary.pageId;
    const changes = {
      ...(isTitle ? { title } : {}),
      ...(isPage && pageId !== null ? { pageId } : {}),
    };
    return Object.keys(changes).length > 0 ? changes : null;
  }

  private async send(): Promise<void> {
    const changes = this.changes();
    if (changes === null || this.isHeld) {
      return;
    }
    const { id, title, pageId } = this.now;
    const { seenUpdatedAt } = this;
    if (id === null || seenUpdatedAt !== undefined) {
      this.tries.push({ title, pageId: pageId ?? undefined });
    }
    const about =
      id === null
        ? { key: this.key }
        : {
            was: this.names,
            seenUpdatedAt,
            previousPageId: this.previousPageId,
          };
    const result = await send({ id, ...about, ...changes });
    await this.answered(changes, result, seenUpdatedAt);
  }

  private async answered(
    changes: Partial<Written>,
    result: KeepPageResult,
    seenUpdatedAt?: string,
  ): Promise<void> {
    if (!isRead(result)) {
      // Nothing is known of what is stored, so the next save is checked as this one was.
      this.lose(changes);
      return;
    }
    this.seenUpdatedAt = undefined;
    if (changes.pageId !== undefined) {
      this.previousPageId = result.pageId;
    }
    // A later edit may already be queued while this answer was on its way.
    for (const field of ['title', 'pageId'] as const) {
      if (changes[field] === this.now[field] && changes[field] === result[field]) {
        this.typed.delete(field);
      }
    }
    if (result.kind === 'stale') {
      await this.meet(changes, result, seenUpdatedAt);
    } else {
      await this.keep(changes, result);
    }
  }

  /** Refused: by an earlier try of this page that did arrive, or else by someone, or elsewhere. */
  private async meet(sent: Partial<Written>, now: KeptPage, refused?: string): Promise<void> {
    const renamedOnly = this.inLibrary.pageId === now.pageId && this.inLibrary.title !== now.title;
    this.inLibrary = { title: now.title, pageId: now.pageId };
    if (renamedOnly && sent.pageId !== undefined && isRenamed(sent, now)) {
      // The page itself has not changed, so the only new decision is which title to keep.
      await this.send();
      return;
    }
    // Read the same again, it would be refused again.
    if (now.updatedAt !== refused && this.wasSent(now)) {
      this.seenUpdatedAt = now.updatedAt;
      await this.send();
    } else {
      this.tell(sent, now, true);
    }
  }

  /** What the library has that was not sent. `isRefused`: nothing is sent over it unasked. */
  private tell(sent: Partial<Written>, there: KeptPage, isRefused = false): void {
    const theirs = isRenamed(sent, there) ? there.title : null;
    const isOther = isOtherPage(sent, there);
    const choice = isOther || theirs === null ? null : this.choiceOf(theirs);
    if (isOther || (isRefused && choice === null)) {
      this.hold(movedPageText(theirs, isOther), there.updatedAt);
    } else {
      this.told.onMoved(null);
    }
    this.told.onRenamed(choice);
    // Any other name that came along was not shown to the writer.
    if (sent.title !== undefined && choice === null) {
      this.names = [there.title];
    }
  }

  private hold(said: string, updatedAt: string): void {
    // A later edit can restore an earlier title. It still needs a new confirmation.
    this.tries.length = 0;
    this.seenUpdatedAt = updatedAt;
    this.isHeld = true;
    this.told.onMoved(said);
  }

  private readonly choiceOf = (theirs: string): Renamed => ({
    title: theirs,
    settle: (chosen) => this.settle(theirs, chosen),
  });

  private wasSent({ title, pageId }: KeptPage): boolean {
    return this.tries.some((said) => said.title?.trim() === title && said.pageId === pageId);
  }

  private async keep(sent: Partial<Written>, kept: KeptPage): Promise<void> {
    const wasNew = this.now.id === null;
    this.now = { ...this.now, id: kept.id };
    this.inLibrary = { title: kept.title, pageId: kept.pageId };
    const isAsSent = !isRenamed(sent, kept) && !isOtherPage(sent, kept);
    // As an earlier try said it: only the writer's words changed, so they are saved as a change.
    if (wasNew && !isAsSent && this.wasSent(kept)) {
      this.seenUpdatedAt = kept.updatedAt;
      await this.send();
    } else {
      this.tell(sent, kept);
    }
  }

  /** It may have arrived, so what was there before is to be sent too when it comes back. */
  private lose(sent: Partial<Written>): void {
    const { title, pageId } = this.inLibrary;
    this.inLibrary = {
      title: 'title' in sent ? null : title,
      pageId: 'pageId' in sent ? null : pageId,
    };
    if (sent.title !== undefined) {
      this.names = [...this.names, sent.title].slice(-MOST_NAMES);
    }
  }
}
