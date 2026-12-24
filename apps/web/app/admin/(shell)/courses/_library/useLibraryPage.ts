'use client';

import { useRef, useState } from 'react';
import type { Written } from '../_write/useWriting';
import { keepPageAction } from './actions';
import type { KeepPageResult } from './add-item';
import type { LibraryCard } from './load';

/** The page that is open to be written: a new one, or one of the library. */
export interface OpenPage {
  id: string | null;
  title: string;
  pageId: string | null;
}

const NEW_PAGE: OpenPage = { id: null, title: '', pageId: null };
const send = (written: OpenPage): Promise<KeepPageResult> =>
  keepPageAction(written).catch((): KeepPageResult => ({ kind: 'unreachable' }));

/** Sends one after the other: a second new one before the first answer would add it twice. */
class Keeper {
  private last = Promise.resolve();
  private isDue = false;

  constructor(private now: OpenPage) {}

  get title(): string {
    return this.now.title;
  }

  write(written: Written): void {
    this.now = { ...this.now, ...written };
    this.isDue = true;
    this.last = this.last.then(() => this.send());
  }

  /** True once the library has it as it is. Asks again when the last call did not get through. */
  async finish(): Promise<boolean> {
    await this.last;
    await this.send();
    return !this.isDue;
  }

  private async send(): Promise<void> {
    if (!this.isDue) {
      return;
    }
    const sent = this.now;
    const result = await send(sent);
    if (result.kind === 'kept') {
      this.now = { ...this.now, id: result.id };
      this.isDue = sent.title !== this.now.title || sent.pageId !== this.now.pageId;
    }
  }
}

/** Writing a page of the library. The item is there from the first words on. */
export function useLibraryPage(onAdded: (title: string) => void, onChanged: () => void) {
  const [open, setOpen] = useState<OpenPage | null>(null);
  const keeper = useRef(new Keeper(NEW_PAGE));
  const start = (page: OpenPage) => {
    keeper.current = new Keeper(page);
    setOpen(page);
  };
  const written = (next: Written) => {
    keeper.current.write(next);
    setOpen((now) => now && { ...now, ...next });
  };
  const close = async (): Promise<boolean> => {
    const { current } = keeper;
    const isKept = await current.finish();
    if (isKept) {
      setOpen(null);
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
    leave: () => setOpen(null),
    write: () => start(NEW_PAGE),
    goOn: ({ id, title, pageId }: LibraryCard) => start({ id, title, pageId: pageId ?? null }),
  };
}
