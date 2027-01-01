import type { LearnerNote } from '@open-lms/contracts';
import { cutNote } from './cut-note';
import { EMPTY, isSame, wordsOf, type Draft } from './note-draft';
import type { SaverView } from './saver-calls';

/** What the field shows, whoever listens to it, and the one timer until the next try. */
export class SaverBase {
  protected now: SaverView;
  /** The words of the request that is on its way. */
  protected sent: Draft | null = null;
  /** The field is gone. */
  protected left = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(note: LearnerNote | null) {
    this.now = {
      draft: note ? wordsOf(note) : EMPTY,
      status: 'idle',
      note,
      theirs: null,
      behind: false,
    };
  }

  readonly view = (): SaverView => this.now;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  useTheirs(): void {
    const { theirs } = this.now;
    if (theirs !== null) {
      this.set({ note: theirs, theirs: null, draft: wordsOf(theirs), status: 'saved' });
    }
  }

  protected set(change: Partial<SaverView>): void {
    const now = { ...this.now, ...change };
    this.now = { ...now, behind: this.isBehind(now.draft) };
    this.listeners.forEach((listener) => listener());
  }

  /** All of them, or as many as one note takes once nobody is there to shorten them. */
  protected takeWords(): Draft {
    const { draft } = this.now;
    const [part, rest] = this.left ? cutNote(draft.text) : [draft.text, ''];
    const words = { ...draft, text: part };
    this.sent = words;
    // Blanks that no note takes leave the draft too, or it would never be the same as what is kept.
    this.set({ draft: { ...draft, text: part + rest } });
    return words;
  }

  /** An empty field is never sent, so nothing of it is lost. */
  private isBehind(draft: Draft): boolean {
    return this.sent !== null && draft.text.trim() !== '' && !isSame(this.sent, draft);
  }

  protected isWaiting(): boolean {
    return this.timer !== null;
  }

  protected stopTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  protected startTimer(run: () => void, ms: number): void {
    this.stopTimer();
    this.timer = setTimeout(run, ms);
  }
}
