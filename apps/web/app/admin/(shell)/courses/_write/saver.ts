import { PageDocInput, type PageDoc, type SavedPage } from '@open-lms/contracts';
import type { PageCalls } from './pages-client';
import type { SaveState } from './write-copy';

export const SAVE_AFTER_MS = 900;
export const RETRY_AFTER_MS = 5000;

export interface SaverOptions {
  /** The page to write over. Null: the first save makes a new one. */
  page: SavedPage | null;
  calls: PageCalls;
  onState: (state: SaveState) => void;
  /** Kept, as this page. Its id changes when learners were reading the one before. */
  onSaved: (pageId: string) => void;
}

/** These are of the page that was there: what is written goes into a new one. */
const NEEDS_NEW = new Set(['conflict', 'not_found']);

/** Saves a page as it is written: a moment after the last change, one save at a time. */
export class Saver {
  private page: SavedPage | null;
  private waiting: PageDoc | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: SaverOptions) {
    this.page = options.page;
  }

  /** Whether something written is not kept yet. */
  get isDue(): boolean {
    return this.waiting !== null || this.running !== null;
  }

  write(doc: PageDoc): void {
    this.waiting = doc;
    this.options.onState('waiting');
    this.later(SAVE_AFTER_MS);
  }

  /** Saves what is waiting now. True when nothing is left to save. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    await this.running;
    if (this.waiting) {
      this.running = this.run().finally(() => (this.running = null));
      await this.running;
    }
    return !this.isDue;
  }

  /** Writes over what someone else saved meanwhile. */
  async keepMine(): Promise<void> {
    const theirs = this.page && (await this.options.calls.read(this.page.id));
    if (theirs?.ok) {
      this.page = { id: theirs.data.id, revision: theirs.data.revision };
    }
    await this.flush();
  }

  /** What is still waiting is dropped, such as for what someone else saved. */
  stop(): void {
    clearTimeout(this.timer);
  }

  private later(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async run(): Promise<void> {
    while (this.waiting) {
      const doc = this.waiting;
      this.waiting = null;
      const trouble = await this.send(doc);
      if (trouble !== null) {
        // What was written during the call is newer, and holds all of it.
        this.waiting ??= doc;
        this.options.onState(trouble);
        if (trouble === 'failed') {
          this.later(RETRY_AFTER_MS);
        }
        return;
      }
    }
    this.options.onState('saved');
  }

  private async send(doc: PageDoc): Promise<SaveState | null> {
    const checked = PageDocInput.safeParse(doc);
    if (!checked.success) {
      return checked.error.issues.some(({ path }) => path.length === 0) ? 'too_long' : 'refused';
    }
    const answer = await this.put(checked.data);
    if (answer.ok) {
      this.page = answer.data;
      this.options.onSaved(answer.data.id);
      return null;
    }
    if (answer.passes) {
      return 'failed';
    }
    return answer.code === 'page_changed' ? 'changed' : 'refused';
  }

  private async put(doc: PageDoc) {
    const { calls } = this.options;
    if (this.page === null) {
      return calls.add(doc);
    }
    const answer = await calls.save(this.page, doc);
    return !answer.ok && NEEDS_NEW.has(answer.code) ? calls.add(doc) : answer;
  }
}
