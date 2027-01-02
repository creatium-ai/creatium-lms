import {
  chaptersOf,
  MAX_PAGE_EMBEDS,
  PageDocInput,
  type LessonPage,
  type PageDoc,
  type SavedPage,
} from '@open-lms/contracts';
import type { PageCalls } from './pages-client';
import type { SaveState } from './write-copy';

export const SAVE_AFTER_MS = 900;
export const RETRY_AFTER_MS = 5000;
/** Once nobody is there to be told, it is not tried forever. */
export const TRIES_AFTER_LEAVING = 3;
const MAX_UNANSWERED = 10;

/** What the author still has to write in a book before it can be kept. */
function missingIn(doc: PageDoc): SaveState | null {
  const chapters = chaptersOf(doc);
  if (chapters.some(({ title }) => !title.trim())) {
    return 'missing_title';
  }
  const choices = chapters.flatMap((chapter) => chapter.choices ?? []);
  return choices.some(({ label }) => !label.trim()) ? 'missing_choice' : null;
}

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
  private trouble: SaveState | null = null;
  private triesLeft = Infinity;
  private isDropped = false;
  /** Sent, and no answer came. The page may have been kept as one of these. */
  private unanswered: string[] = [];
  private onRead?: (page: LessonPage) => void;

  constructor(private readonly options: SaverOptions) {
    this.page = options.page;
  }

  get saved(): SavedPage | null {
    return this.page;
  }

  rememberUnanswered(doc: PageDoc, onRead?: (page: LessonPage) => void): void {
    this.unanswered = [...this.unanswered, JSON.stringify(doc)].slice(-MAX_UNANSWERED);
    if (onRead) {
      this.onRead = onRead;
      this.options.onState('uncertain');
    }
  }

  /** The restore route already confirmed the source is live. Never write back to it. */
  startCopy(): void {
    this.onRead = undefined;
    this.page = null;
    this.unanswered = [];
  }

  /** A confirmed restore already wrote this revision on the server. */
  restored(page: SavedPage): void {
    this.onRead = undefined;
    this.page = page;
    this.unanswered = [];
    this.options.onState('saved');
  }

  /** Whether something written is not kept yet. */
  get isDue(): boolean {
    return this.waiting !== null || this.running !== null || !!this.onRead;
  }

  /** Whether something written is not kept, and the last try to keep it did not work. */
  get isStuck(): boolean {
    return !!this.onRead || (this.waiting !== null && this.trouble !== null);
  }

  write(doc: PageDoc): void {
    this.onRead = undefined;
    this.waiting = doc;
    const missing = missingIn(doc);
    if (missing) {
      clearTimeout(this.timer);
      this.trouble = missing;
      this.options.onState(this.trouble);
      return;
    }
    this.options.onState('waiting');
    this.later(SAVE_AFTER_MS);
  }

  /** Saves what is waiting now. True when nothing is left to save. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    await this.running;
    // With no new typing, check the restore without writing the old words back.
    if (this.onRead && this.page) {
      const read = await this.options.calls.read(this.page.id);
      if (read.ok) {
        this.onRead?.(read.data);
      }
    }
    if (this.waiting) {
      this.running = this.run().finally(() => (this.running = null));
      await this.running;
    }
    return !this.isDue;
  }

  /** Writes over what someone else saved meanwhile. */
  async keepMine(): Promise<void> {
    const theirs = this.page && (await this.options.calls.read(this.page.id));
    if (theirs?.ok && theirs.data.doc.book && !this.waiting?.book) {
      this.options.onState('now_book');
      return;
    }
    if (theirs?.ok) {
      this.page = { id: theirs.data.id, revision: theirs.data.revision };
    }
    await this.flush();
  }

  /** The screen is gone: what is still waiting is saved at once. */
  leave(): void {
    if (this.waiting && !this.isDropped) {
      this.triesLeft = TRIES_AFTER_LEAVING;
      void this.flush();
    }
  }

  /** What is still waiting is not wanted, such as when what someone else saved is. */
  drop(): void {
    this.onRead = undefined;
    clearTimeout(this.timer);
    this.isDropped = true;
    this.waiting = null;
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
      this.trouble = trouble;
      if (this.isDropped) {
        return;
      }
      if (trouble !== null) {
        // What was written during the call is newer, and holds all of it.
        this.waiting ??= doc;
        this.options.onState(trouble);
        this.triesLeft -= 1;
        if (trouble === 'failed' && this.triesLeft > 0) {
          this.later(RETRY_AFTER_MS);
        }
        return;
      }
    }
    this.options.onState('saved');
  }

  private async send(doc: PageDoc): Promise<SaveState | null> {
    const missing = missingIn(doc);
    if (missing) {
      return missing;
    }
    const checked = PageDocInput.safeParse(doc);
    if (!checked.success) {
      if (doc.content.filter((part) => part.type === 'embed').length > MAX_PAGE_EMBEDS) {
        return 'too_many_embeds';
      }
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
    const answer = await this.over(this.page, doc);
    return !answer.ok && NEEDS_NEW.has(answer.code) ? calls.add(doc) : answer;
  }

  /** Writes over the page. A save of ours whose answer was lost is not one of someone else. */
  private async over(page: SavedPage, doc: PageDoc) {
    const { calls } = this.options;
    let answer = await calls.save(page, doc);
    if (!answer.ok && answer.code === 'page_changed' && this.unanswered.length > 0) {
      const now = await calls.read(page.id);
      if (now.ok && this.unanswered.includes(JSON.stringify(now.data.doc))) {
        answer = await calls.save({ id: page.id, revision: now.data.revision }, doc);
      }
    }
    if (answer.ok) {
      this.unanswered = [];
    } else if (answer.passes) {
      this.rememberUnanswered(doc);
    }
    return answer;
  }
}
