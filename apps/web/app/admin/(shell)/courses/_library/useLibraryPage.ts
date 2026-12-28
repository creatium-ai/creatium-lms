'use client';

import { useRef, useState } from 'react';
import { useFocusKept } from '../../../_ui/useFocusKept';
import type { Written } from '../_write/useWriting';
import { keepPageAction } from './actions';
import type { KeepPageResult } from './add-item';
import { libraryList } from './library-list';
import type { LibraryCard } from './load';

/** The page that is open to be written: a new one, or one of the library. */
export interface OpenPage {
  id: string | null;
  title: string;
  pageId: string | null;
}

const NEW_PAGE: OpenPage = { id: null, title: '', pageId: null };
const send = (item: { id: string | null } & Partial<Written>): Promise<KeepPageResult> =>
  keepPageAction(item).catch((): KeepPageResult => ({ kind: 'unreachable' }));

/** What the library has of the page. Null: nothing yet, or nobody knows after a lost answer. */
type InLibrary = Record<'title' | 'pageId', string | null>;

/** Sends one after the other: a second new one before the first answer would add it twice. */
class Keeper {
  private last = Promise.resolve();
  private inLibrary: InLibrary;

  constructor(private now: OpenPage) {
    this.inLibrary = { title: now.title, pageId: now.pageId };
  }

  get title(): string {
    return this.now.title;
  }

  write(written: Written): void {
    this.now = { ...this.now, ...written };
    this.last = this.last.then(() => this.send());
  }

  /** True once the library has it as it is. Asks again when the last call did not get through. */
  async finish(): Promise<boolean> {
    await this.last;
    await this.send();
    return this.changes() === null;
  }

  /** Only what was changed here, so it undoes nothing another person changed meanwhile. */
  private changes(): Partial<Written> | null {
    const { title, pageId } = this.now;
    const changes = {
      ...(title === this.inLibrary.title ? {} : { title }),
      ...(pageId === null || pageId === this.inLibrary.pageId ? {} : { pageId }),
    };
    return Object.keys(changes).length > 0 ? changes : null;
  }

  private async send(): Promise<void> {
    const changes = this.changes();
    if (changes === null) {
      return;
    }
    const result = await send({ id: this.now.id, ...changes });
    if (result.kind === 'kept') {
      this.now = { ...this.now, id: result.id };
      this.inLibrary = { ...this.inLibrary, ...changes };
      return;
    }
    // It may have arrived, so the name of before is to be sent too when it comes back.
    const { title, pageId } = this.inLibrary;
    this.inLibrary = {
      title: 'title' in changes ? null : title,
      pageId: 'pageId' in changes ? null : pageId,
    };
  }
}

export interface LibraryPageOptions {
  /** What the list of the library shows now. Left out where there is no such list. */
  shown?: unknown;
  onAdded: (title: string) => void;
  /** A page was written on, and nothing was added. */
  onChanged: () => void;
}

/** Writing a page of the library. The item is there from the first words on. */
export function useLibraryPage({ shown, onAdded, onChanged }: LibraryPageOptions) {
  const [open, setOpen] = useState<OpenPage | null>(null);
  const cardMayLeave = useFocusKept({ shown, asking: open !== null, list: libraryList });
  const keeper = useRef(new Keeper(NEW_PAGE));
  const start = (page: OpenPage) => {
    keeper.current = new Keeper(page);
    setOpen(page);
  };
  const written = (next: Written) => {
    keeper.current.write(next);
    setOpen((now) => now && { ...now, ...next });
  };
  /** Left without the last words, an earlier save can still take the card out of the list. */
  const leave = () => {
    cardMayLeave();
    setOpen(null);
  };
  const close = async (): Promise<boolean> => {
    const { current } = keeper;
    const isKept = await current.finish();
    if (isKept) {
      leave();
      if (open?.id === null && current.title !== '') {
        onAdded(current.title);
      } else {
        onChanged();
      }
    }
    return isKept;
  };
  return {
    open,
    written,
    close,
    leave,
    write: () => start(NEW_PAGE),
    goOn: ({ id, title, pageId }: LibraryCard) => start({ id, title, pageId: pageId ?? null }),
  };
}
