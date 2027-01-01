import type { SaveStatus } from './note-draft';
import type { SaverBase } from './saver-base';
import type { SaverView } from './saver-calls';

const SETTLED: ReadonlySet<SaveStatus> = new Set(['idle', 'saved', 'empty']);
/** No other try follows. */
const REFUSED: ReadonlySet<SaveStatus> = new Set(['full', 'closed', 'signed_out', 'failed']);

export const isSettled = (status: SaveStatus): boolean => SETTLED.has(status);

/** What only waits for its time is sent while the page closes, but not words behind a request. */
export const isAtRisk = ({ behind, status }: SaverView): boolean =>
  behind || (!isSettled(status) && status !== 'saving');

interface LeftView {
  /** A note that cannot be saved, for the person to copy. */
  refused: SaverView | null;
  atRisk: boolean;
}

export const NOTHING_LEFT: LeftView = { refused: null, atRisk: false };

/** The fields that are gone while their words are not kept yet. */
class LeftNotes {
  private savers: SaverBase[] = [];
  private now = NOTHING_LEFT;
  private readonly listeners = new Set<() => void>();

  readonly view = (): LeftView => this.now;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  hold(saver: SaverBase): void {
    this.savers.push(saver);
    saver.subscribe(this.look);
    this.look();
  }

  /** Its field is there again. */
  release(saver: SaverBase): void {
    this.savers = this.savers.filter((one) => one !== saver);
    this.look();
  }

  /** The person has seen the note that cannot be saved. */
  close(): void {
    this.savers = this.savers.filter((one) => one.view() !== this.now.refused);
    this.look();
  }

  private readonly look = (): void => {
    this.savers = this.savers.filter((one) => !isSettled(one.view().status));
    const views = this.savers.map((one) => one.view());
    const refused = views.find(({ status }) => REFUSED.has(status)) ?? null;
    const atRisk = views.some(isAtRisk);
    if (refused !== this.now.refused || atRisk !== this.now.atRisk) {
      this.now = { refused, atRisk };
      this.listeners.forEach((listener) => listener());
    }
  };
}

export const leftNotes = new LeftNotes();
