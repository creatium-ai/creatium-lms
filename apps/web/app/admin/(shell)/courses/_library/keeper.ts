import { newId } from '../../../../_ui/new-id';
import type { Written } from '../_write/useWriting';
import { keepPageAction } from './actions';
import type { KeepPageResult, KeptPage } from './add-item';
import { movedPageText } from './copy';

/** The page that is open to be written: a new one, or one of the library. */
export interface OpenPage {
  id: string | null;
  title: string;
  pageId: string | null;
}

type Sent = { id: string | null; key?: string } & Partial<Written>;
const send = (item: Sent): Promise<KeepPageResult> =>
  keepPageAction(item).catch((): KeepPageResult => ({ kind: 'unreachable' }));

/** What the library has of the page. Null: nothing yet, or nobody knows after a lost answer. */
type InLibrary = Record<'title' | 'pageId', string | null>;

/** What was sent that the item does not have: somebody else changed it meanwhile. */
function movedFrom(sent: Partial<Written>, kept: KeptPage): string | null {
  const isTitle = sent.title !== undefined && sent.title.trim() !== kept.title;
  const isPage = sent.pageId !== undefined && sent.pageId !== kept.pageId;
  return isTitle || isPage ? movedPageText(isTitle ? kept.title : null, isPage) : null;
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

  constructor(
    private now: OpenPage,
    private readonly onMoved: (said: string | null) => void,
  ) {
    this.inLibrary = { title: now.title, pageId: now.pageId };
  }

  /** As the library has it, or as written here while that is not known. */
  get title(): string {
    return this.inLibrary.title ?? this.now.title;
  }

  write(written: Written): void {
    for (const field of ['title', 'pageId'] as const) {
      if (written[field] !== this.now[field]) {
        this.typed.add(field);
      }
    }
    this.now = { ...this.now, ...written };
    this.last = this.last.then(() => this.send());
  }

  /** True once the library has it as it is. Asks again when the last call did not get through. */
  async finish(): Promise<boolean> {
    if (this.isHeld) {
      this.isHeld = false;
      this.onMoved(null);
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
    const result = await send({ id, ...(id === null && { key: this.key }), ...changes });
    if (result.kind === 'kept') {
      this.keep(changes, result);
    } else {
      this.lose(changes);
    }
  }

  private keep(sent: Partial<Written>, kept: KeptPage & { kind: 'kept' }): void {
    this.now = { ...this.now, id: kept.id };
    this.inLibrary = { title: kept.title, pageId: kept.pageId };
    const moved = movedFrom(sent, kept);
    if (moved !== null) {
      this.isHeld = true;
      this.onMoved(moved);
    }
  }

  /** It may have arrived, so what was there before is to be sent too when it comes back. */
  private lose(sent: Partial<Written>): void {
    const { title, pageId } = this.inLibrary;
    this.inLibrary = {
      title: 'title' in sent ? null : title,
      pageId: 'pageId' in sent ? null : pageId,
    };
  }
}
