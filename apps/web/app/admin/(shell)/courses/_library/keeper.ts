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

type Sent = { id: string | null; key?: string; was?: string[] } & Partial<Written>;
const send = (item: Sent): Promise<KeepPageResult> =>
  keepPageAction(item).catch((): KeepPageResult => ({ kind: 'unreachable' }));

/** What the library has of the page. Null: nothing yet, or nobody knows after a lost answer. */
type InLibrary = Record<'title' | 'pageId', string | null>;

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
  /** Of a new page: the same for every try to add it, so it is added once. */
  private readonly key = newId();
  /** What was written here since the page was opened: only that is ever sent. */
  private readonly typed = new Set<keyof Written>();
  /** Somebody else's change is on screen. Nothing is sent until "Done" is chosen under it. */
  private isHeld = false;

  /** What it was called for the writer. Any other name in the library is that of someone else. */
  private names: string[];

  constructor(
    private now: OpenPage,
    private readonly told: Told,
  ) {
    this.inLibrary = { title: now.title, pageId: now.pageId };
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
    const { id } = this.now;
    const about = id === null ? { key: this.key } : { was: this.names };
    const result = await send({ id, ...about, ...changes });
    if (result.kind === 'kept' || result.kind === 'renamed') {
      this.keep(changes, result);
    } else {
      this.lose(changes);
    }
  }

  private keep(sent: Partial<Written>, kept: KeptPage): void {
    this.now = { ...this.now, id: kept.id };
    this.inLibrary = { title: kept.title, pageId: kept.pageId };
    const theirs = isRenamed(sent, kept) ? kept.title : null;
    this.isHeld = isOtherPage(sent, kept);
    this.told.onMoved(this.isHeld ? movedPageText(theirs) : null);
    this.told.onRenamed(this.isHeld || theirs === null ? null : this.choiceOf(theirs));
    // Any other name that came along was not shown to the writer.
    if (sent.title !== undefined && (theirs === null || this.isHeld)) {
      this.names = [kept.title];
    }
  }

  private readonly choiceOf = (theirs: string): Renamed => ({
    title: theirs,
    settle: (chosen) => this.settle(theirs, chosen),
  });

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
