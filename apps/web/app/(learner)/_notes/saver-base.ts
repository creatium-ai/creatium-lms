import type { LearnerNote } from '@open-lms/contracts';
import { EMPTY, wordsOf } from './note-draft';
import type { SaverView } from './saver-calls';

/** What the field shows, whoever listens to it, and the one timer until the next try. */
export class SaverBase {
  protected now: SaverView;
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

  protected show(now: SaverView): void {
    this.now = now;
    this.listeners.forEach((listener) => listener());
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
